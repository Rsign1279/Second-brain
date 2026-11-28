// Creates a fresh local database with all migrations applied.
// Usage: node scripts/db-reset.mjs <dbname>   (LOCAL_PG_URL, default localhost:54329)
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
await c.query(`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`);
for (const f of readdirSync("db/migrations").filter((f) => f.endsWith(".sql")).sort()) {
  await c.query(readFileSync(`db/migrations/${f}`, "utf8"));
  await c.query(`insert into schema_migrations (name) values ($1) on conflict do nothing`, [f]);
}
await c.end();
console.log(`database ${name} ready`);
