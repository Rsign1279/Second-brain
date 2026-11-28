import type { ClientBase } from "pg";
import { MIGRATIONS } from "./migrations.generated";

/** Applies pending migrations in order, each in its own transaction, recording them in schema_migrations. */
export async function migrate(c: ClientBase): Promise<{ applied: string[]; already: string[] }> {
  await c.query(`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`);
  const done = new Set((await c.query<{ name: string }>(`select name from schema_migrations`)).rows.map((r) => r.name));
  const applied: string[] = [];
  for (const m of MIGRATIONS) {
    if (done.has(m.name)) continue;
    await c.query("begin");
    try {
      await c.query(m.sql);
      await c.query(`insert into schema_migrations (name) values ($1)`, [m.name]);
      await c.query("commit");
      applied.push(m.name);
    } catch (e) {
      await c.query("rollback");
      throw new Error(`migration ${m.name} failed: ${(e as Error).message}`);
    }
  }
  return { applied, already: [...done] };
}
