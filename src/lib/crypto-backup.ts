/**
 * Passphrase-encrypted backups. Isomorphic: uses only globalThis.crypto.subtle
 * (browsers and Node >= 20). No dependencies, only standard primitives.
 *
 * FILE FORMAT (".sbbackup", UTF-8 JSON):
 *   {
 *     "format": "second-brain-encrypted-backup",
 *     "version": 1,
 *     "kdf":    { "name": "PBKDF2", "hash": "SHA-256", "iterations": 600000, "salt": "<base64, 16 bytes>" },
 *     "cipher": { "name": "AES-GCM", "iv": "<base64, 12 bytes>" },
 *     "ciphertext": "<base64: AES-256-GCM ciphertext followed by the 16-byte auth tag>"
 *   }
 *
 * Key      = PBKDF2-HMAC-SHA256(utf8(passphrase), salt, iterations) -> 32 bytes
 * Cipher   = AES-256-GCM, 96-bit IV, 128-bit tag, no additional authenticated data
 * Plaintext = UTF-8 text (normally the JSON export).
 *
 * Decrypt with any tool, e.g. OpenSSL-free: scripts/decrypt-backup.mjs, or
 * WebCrypto / Python `cryptography` (PBKDF2HMAC + AESGCM). The passphrase cannot
 * be recovered: without it the file is unreadable.
 */

export const BACKUP_FORMAT = "second-brain-encrypted-backup";
export const DEFAULT_ITERATIONS = 600_000;
export const MIN_ITERATIONS = 600_000;
const MAX_ITERATIONS = 10_000_000;

export type BackupEnvelope = {
  format: typeof BACKUP_FORMAT;
  version: 1;
  kdf: { name: "PBKDF2"; hash: "SHA-256"; iterations: number; salt: string };
  cipher: { name: "AES-GCM"; iv: string };
  ciphertext: string;
};

export class BackupError extends Error {}

function subtle(): SubtleCrypto {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new BackupError("Web Crypto is not available in this environment (a secure context is required)");
  return s;
}

export function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number, usage: "encrypt" | "decrypt") {
  const base = await subtle().importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return subtle().deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, base, { name: "AES-GCM", length: 256 }, false, [usage]);
}

export async function encryptBackup(plaintext: string, passphrase: string, iterations = DEFAULT_ITERATIONS): Promise<string> {
  if (!passphrase) throw new BackupError("A passphrase is required");
  if (iterations < MIN_ITERATIONS) throw new BackupError(`At least ${MIN_ITERATIONS} PBKDF2 iterations are required`);
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, iterations, "encrypt");
  const ct = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plaintext)));
  const env: BackupEnvelope = {
    format: BACKUP_FORMAT, version: 1,
    kdf: { name: "PBKDF2", hash: "SHA-256", iterations, salt: toBase64(salt) },
    cipher: { name: "AES-GCM", iv: toBase64(iv) },
    ciphertext: toBase64(ct),
  };
  return JSON.stringify(env);
}

export function isEncryptedBackup(text: string): boolean {
  try { return JSON.parse(text)?.format === BACKUP_FORMAT; } catch { return false; }
}

export function parseEnvelope(envelopeJson: string): BackupEnvelope {
  let e: BackupEnvelope;
  try { e = JSON.parse(envelopeJson); } catch { throw new BackupError("This file is not a valid encrypted backup (not JSON)"); }
  if (!e || e.format !== BACKUP_FORMAT) throw new BackupError("This file is not a Second Brain encrypted backup");
  if (e.version !== 1) throw new BackupError(`Unsupported backup version ${String(e.version)}`);
  if (e.kdf?.name !== "PBKDF2" || e.kdf.hash !== "SHA-256" || e.cipher?.name !== "AES-GCM") throw new BackupError("Unsupported encryption parameters");
  if (!Number.isInteger(e.kdf.iterations) || e.kdf.iterations < MIN_ITERATIONS || e.kdf.iterations > MAX_ITERATIONS) throw new BackupError("Unsupported or unsafe iteration count");
  if (typeof e.kdf.salt !== "string" || typeof e.cipher.iv !== "string" || typeof e.ciphertext !== "string") throw new BackupError("Backup file is incomplete");
  return e;
}

export async function decryptBackup(envelopeJson: string, passphrase: string): Promise<string> {
  const e = parseEnvelope(envelopeJson);
  let salt: Uint8Array<ArrayBuffer>, iv: Uint8Array<ArrayBuffer>, ct: Uint8Array<ArrayBuffer>;
  try { salt = fromBase64(e.kdf.salt); iv = fromBase64(e.cipher.iv); ct = fromBase64(e.ciphertext); }
  catch { throw new BackupError("Backup file is corrupted (invalid base64)"); }
  if (iv.length !== 12 || salt.length < 8) throw new BackupError("Backup file is corrupted (bad salt or IV length)");
  const key = await deriveKey(passphrase, salt, e.kdf.iterations, "decrypt");
  try {
    return new TextDecoder().decode(await subtle().decrypt({ name: "AES-GCM", iv }, key, ct));
  } catch {
    throw new BackupError("Could not decrypt: the passphrase is wrong or the file has been modified");
  }
}
