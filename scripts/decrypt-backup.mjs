#!/usr/bin/env node
// Standalone decryptor for Second Brain encrypted backups (.sbbackup). No dependencies.
// Usage: SB_BACKUP_PASSPHRASE=... node scripts/decrypt-backup.mjs backup.sbbackup > export.json
// If SB_BACKUP_PASSPHRASE is unset, the passphrase is read from the terminal (hidden).
// Format: PBKDF2-HMAC-SHA256 -> AES-256-GCM; see the header of src/lib/crypto-backup.ts.
import { readFileSync } from "node:fs";
import { pbkdf2Sync, createDecipheriv } from "node:crypto";
import { createInterface } from "node:readline";

const file = process.argv[2];
if (!file) { console.error("Usage: node scripts/decrypt-backup.mjs <file.sbbackup> > export.json"); process.exit(2); }

function fail(msg) { console.error(`error: ${msg}`); process.exit(1); }

async function ask(prompt) {
  if (!process.stdin.isTTY) fail("no passphrase: set SB_BACKUP_PASSPHRASE or run in a terminal");
  process.stderr.write(prompt);
  const rl = createInterface({ input: process.stdin, terminal: false });
  const { stdin } = process;
  stdin.setRawMode?.(true);
  return await new Promise((resolve) => {
    let buf = "";
    stdin.resume();
    stdin.setEncoding("utf8");
    stdin.on("data", function onData(ch) {
      for (const c of ch) {
        if (c === "\r" || c === "\n" || c === "\u0004") {
          stdin.setRawMode?.(false); stdin.removeListener("data", onData); stdin.pause(); rl.close();
          process.stderr.write("\n"); return resolve(buf);
        }
        if (c === "\u0003") { stdin.setRawMode?.(false); process.stderr.write("\n"); process.exit(130); }
        if (c === "\u007f") buf = buf.slice(0, -1); else buf += c;
      }
    });
  });
}

let env;
try { env = JSON.parse(readFileSync(file, "utf8")); } catch (e) { fail(`cannot read ${file}: ${e.message}`); }
if (env?.format !== "second-brain-encrypted-backup" || env.version !== 1) fail("not a Second Brain encrypted backup (version 1)");
if (env.kdf?.name !== "PBKDF2" || env.kdf.hash !== "SHA-256" || env.cipher?.name !== "AES-GCM") fail("unsupported encryption parameters");

const passphrase = process.env.SB_BACKUP_PASSPHRASE ?? (await ask("Passphrase: "));
const salt = Buffer.from(env.kdf.salt, "base64");
const iv = Buffer.from(env.cipher.iv, "base64");
const data = Buffer.from(env.ciphertext, "base64");
if (data.length < 16) fail("ciphertext too short");
const key = pbkdf2Sync(passphrase, salt, env.kdf.iterations, 32, "sha256");
try {
  const d = createDecipheriv("aes-256-gcm", key, iv);
  d.setAuthTag(data.subarray(data.length - 16));
  const out = Buffer.concat([d.update(data.subarray(0, data.length - 16)), d.final()]);
  process.stdout.write(out);
} catch {
  fail("could not decrypt: wrong passphrase or the file has been modified");
}
