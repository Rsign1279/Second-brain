#!/usr/bin/env node
// Blocks commits that contain credentials or personal-data files.
// Usage: node scripts/scan-secrets.mjs [--staged]   (default: all tracked files)
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync, statSync } from "node:fs";

const staged = process.argv.includes("--staged");
const files = execFileSync("git", staged ? ["diff", "--cached", "--name-only", "--diff-filter=ACM"] : ["ls-files"], { encoding: "utf8" })
  .split("\n").filter(Boolean);

const FORBIDDEN_PATHS = [/^mission\//, /^data\//, /^exports?\//, /^backups?\//, /\.jsonl$/, /\.sbbackup$/, /\.age$/, /\.dump$/, /(^|\/)\.env(\.|$)(?!example)/, /second-brain-\d{4}-\d{2}-\d{2}\./];
const PATTERNS = [
  ["Anthropic key", /sk-ant-[A-Za-z0-9_-]{20,}/],
  ["OpenAI-style key", /\bsk-(?:proj-)?[A-Za-z0-9]{32,}\b/],
  ["GitHub token", /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})\b/],
  ["AWS access key", /\bAKIA[0-9A-Z]{16}\b/],
  ["Slack token", /\bxox[abprs]-[A-Za-z0-9-]{20,}\b/],
  ["Private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["Supabase secret key", /\bsb_secret_[A-Za-z0-9_-]{20,}\b/],
  ["JWT (possible service-role key)", /\beyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{40,}\.[A-Za-z0-9_-]{20,}\b/],
  ["Postgres URL with password", /postgres(?:ql)?:\/\/[^\s:@/]+:[^\s@/]{6,}@[^\s]+/],
  ["Vercel token", /\bvercel_[A-Za-z0-9]{20,}\b/],
];
const ALLOW = new Set(["scripts/scan-secrets.mjs", "src/lib/knowledge/normalize.ts", "tests/unit/normalize.test.ts", "tests/fixtures/sample-bundle.json", "package-lock.json"]);

let bad = 0;
for (const f of files) {
  if (FORBIDDEN_PATHS.some((r) => r.test(f))) { console.error(`✖ ${f}: personal-data or secret file must not be committed`); bad++; continue; }
  if (ALLOW.has(f) || !existsSync(f) || statSync(f).size > 2_000_000) continue;
  const text = readFileSync(f, "utf8");
  for (const [name, re] of PATTERNS) {
    if (re.test(text)) { console.error(`✖ ${f}: ${name}`); bad++; }
  }
}
if (bad) { console.error(`\n${bad} problem(s). Commit blocked.`); process.exit(1); }
console.log(`secret scan ok (${files.length} files)`);
