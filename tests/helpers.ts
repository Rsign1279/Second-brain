import pg from "pg";
export const OWNER = "11111111-1111-4111-8111-111111111111";
export const OTHER = "22222222-2222-4222-8222-222222222222";
export const url = process.env.TEST_DATABASE_URL ?? "postgresql://postgres@localhost:54329/sb_test";

export async function admin() {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  return c;
}

/** Same mechanism the app uses: role authenticated + JWT claims, inside a transaction. */
export async function asUser<T>(sub: string | null, fn: (c: pg.Client) => Promise<T>, commit = false): Promise<T> {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    await c.query("begin");
    await c.query(sub ? "set local role authenticated" : "set local role anon");
    await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(sub ? { sub, role: "authenticated" } : { role: "anon" })]);
    const out = await fn(c);
    await c.query(commit ? "commit" : "rollback");
    return out;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    await c.end();
  }
}

export async function seedOwner() {
  const a = await admin();
  await a.query(`insert into auth.users (id,email) values ($1,'owner@example.test'),($2,'intruder@example.test') on conflict do nothing`, [OWNER, OTHER]);
  await a.query(`insert into app_owner (owner_id) values ($1) on conflict do nothing`, [OWNER]);
  await a.end();
}
