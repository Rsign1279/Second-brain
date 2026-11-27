#!/usr/bin/env node
// Fails if server-only secrets or modules leaked into the client bundle (.next/static).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = ".next/static";
const NEEDLES = [/DATABASE_URL/, /SUPABASE_SERVICE_ROLE/, /service_role/, /TEST_AUTH_SECRET/, /TEST_OWNER_PASSWORD/, /set local role authenticated/, /postgres(?:ql)?:\/\//];
const values = ["DATABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "TEST_AUTH_SECRET", "TEST_OWNER_PASSWORD"].map((k) => process.env[k]).filter((v) => v && v.length > 8);
let hits = 0;
function walk(d) {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    if (!/\.(js|css|html|json)$/.test(n)) continue;
    const t = readFileSync(p, "utf8");
    for (const re of NEEDLES) if (re.test(t)) { console.error(`✖ ${p} contains ${re}`); hits++; }
    for (const v of values) if (t.includes(v)) { console.error(`✖ ${p} contains a secret value`); hits++; }
  }
}
walk(root);
if (hits) process.exit(1);
console.log("client bundle clean");
