// Creates a fresh local database with the Supabase shim + all migrations.
// Usage: node scripts/db-reset.mjs <dbname>   (uses PG* env vars / localhost:54329)
import { readFileSync, readdirSync } from "node:fs";
import pg from "pg";

const name = process.argv[2] ?? "sb_test";
if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error("bad db name");
const base = process.env.LOCAL_PG_URL ?? "postgresql://postgres@localhost:54329/postgres";
const admin = new pg.Client({ connectionString: base });
await admin.connect();
await admin.query(`drop database if exists ${name} with (force)`);
await admin.query(`create database ${name}`);
await admin.end();
const c = new pg.Client({ connectionString: base.replace(/\/[^/]*$/, `/${name}`) });
await c.connect();
await c.query(readFileSync("supabase/test-shim/00_supabase_shim.sql", "utf8"));
for (const f of readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort()) {
  await c.query(readFileSync(`supabase/migrations/${f}`, "utf8"));
}
await c.end();
console.log(`database ${name} ready`);
