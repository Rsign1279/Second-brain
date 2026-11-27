import "server-only";
import { Pool, type PoolClient } from "pg";

declare global {
  var __sbPool: Pool | undefined;
}

function makePool(): Pool {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not configured");
  const local = /@(localhost|127\.0\.0\.1)|host=\/|^postgres(ql)?:\/\/[^@]*@\//.test(url) || url.includes("%2Ftmp");
  const ca = process.env.DATABASE_CA_CERT?.replace(/\\n/g, "\n");
  const cleaned = url.replace(/([?&])sslmode=[^&]*&?/, "$1").replace(/[?&]$/, "");
  return new Pool({
    connectionString: cleaned,
    max: Number(process.env.DATABASE_POOL_MAX ?? 3),
    idleTimeoutMillis: 10_000,
    ssl: local ? undefined : ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false },
  });
}

export function pool(): Pool {
  globalThis.__sbPool ??= makePool();
  return globalThis.__sbPool;
}

/**
 * Runs fn inside a transaction as the `authenticated` role with the given
 * user's JWT claims, so Postgres row-level security decides what is visible.
 * The application never queries personal data with a privileged role.
 */
export async function withUser<T>(userId: string, fn: (c: PoolClient) => Promise<T>): Promise<T> {
  if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new Error("invalid user id");
  const client = await pool().connect();
  try {
    await client.query("begin");
    await client.query("set local role authenticated");
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: userId, role: "authenticated" }),
    ]);
    await client.query("set local statement_timeout = '15s'");
    const out = await fn(client);
    await client.query("commit");
    return out;
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
