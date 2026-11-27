import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { BACKUP_FORMAT, decryptBackup, encryptBackup, fromBase64, isEncryptedBackup, toBase64 } from "@/lib/crypto-backup";

const text = JSON.stringify({ hello: "wörld ✓", n: [1, 2, 3] });

describe("crypto-backup", () => {
  it("roundtrips, including unicode", async () => {
    const env = await encryptBackup(text, "correct horse battery staple");
    expect(await decryptBackup(env, "correct horse battery staple")).toBe(text);
  });

  it("has the documented envelope fields", async () => {
    const e = JSON.parse(await encryptBackup(text, "pw"));
    expect(e.format).toBe(BACKUP_FORMAT);
    expect(e.version).toBe(1);
    expect(e.kdf).toMatchObject({ name: "PBKDF2", hash: "SHA-256" });
    expect(e.kdf.iterations).toBeGreaterThanOrEqual(600_000);
    expect(fromBase64(e.kdf.salt)).toHaveLength(16);
    expect(e.cipher.name).toBe("AES-GCM");
    expect(fromBase64(e.cipher.iv)).toHaveLength(12);
    expect(typeof e.ciphertext).toBe("string");
    expect(e.ciphertext).not.toContain("wörld");
    expect(isEncryptedBackup(JSON.stringify(e))).toBe(true);
  });

  it("uses fresh salt and IV each time", async () => {
    const a = JSON.parse(await encryptBackup(text, "pw"));
    const b = JSON.parse(await encryptBackup(text, "pw"));
    expect(a.kdf.salt).not.toBe(b.kdf.salt);
    expect(a.cipher.iv).not.toBe(b.cipher.iv);
  });

  it("fails clearly with the wrong passphrase", async () => {
    const env = await encryptBackup(text, "right");
    await expect(decryptBackup(env, "wrong")).rejects.toThrow(/passphrase is wrong/);
  });

  it("detects tampering with ciphertext, iv and salt", async () => {
    const e = JSON.parse(await encryptBackup(text, "pw"));
    const flip = (b64: string) => { const b = fromBase64(b64); b[0] ^= 1; return toBase64(b); };
    await expect(decryptBackup(JSON.stringify({ ...e, ciphertext: flip(e.ciphertext) }), "pw")).rejects.toThrow(/modified/);
    await expect(decryptBackup(JSON.stringify({ ...e, cipher: { ...e.cipher, iv: flip(e.cipher.iv) } }), "pw")).rejects.toThrow(/modified/);
    await expect(decryptBackup(JSON.stringify({ ...e, kdf: { ...e.kdf, salt: flip(e.kdf.salt) } }), "pw")).rejects.toThrow(/modified/);
  });

  it("rejects non-backups and weak iteration counts", async () => {
    await expect(decryptBackup("{}", "pw")).rejects.toThrow(/not a Second Brain/);
    await expect(decryptBackup("nope", "pw")).rejects.toThrow(/not a valid/);
    const e = JSON.parse(await encryptBackup(text, "pw"));
    await expect(decryptBackup(JSON.stringify({ ...e, kdf: { ...e.kdf, iterations: 10 } }), "pw")).rejects.toThrow(/iteration/);
    await expect(encryptBackup(text, "")).rejects.toThrow();
  });

  it("is decryptable by the standalone Node script", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "sbb-"));
    const f = path.join(dir, "b.sbbackup");
    writeFileSync(f, await encryptBackup(text, "script-pass"));
    const out = execFileSync("node", [path.resolve("scripts/decrypt-backup.mjs"), f], { env: { ...process.env, SB_BACKUP_PASSPHRASE: "script-pass" } }).toString();
    expect(out).toBe(text);
  });
});
