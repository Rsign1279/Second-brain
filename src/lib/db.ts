import "server-only";
import { Pool, type PoolClient } from "pg";

declare global {
  var __sbPool: Pool | undefined;
}

export function isLocalDatabase(url: string): boolean {
  try {
    const u = new URL(url);
    const host = decodeURIComponent(u.hostname).replace(/^\[|\]$/g, "");
    if (!host || host.startsWith("/")) return true; // unix socket
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

/**
 * TLS policy: local databases use no TLS; remote databases always use verified TLS —
 * against the system CA store by default (Neon, Vercel Postgres, RDS…), or against
 * DATABASE_CA_CERT for a private CA. Unverified TLS only with DATABASE_TLS_INSECURE=1.
 */
export function sslConfig(url: string, env: NodeJS.ProcessEnv = process.env) {
  if (isLocalDatabase(url)) return undefined;
  const ca = env.DATABASE_CA_CERT?.replace(/\\n/g, "\n");
  if (ca) return { ca, rejectUnauthorized: true };
  if (env.DATABASE_TLS_INSECURE === "1") return { rejectUnauthorized: false };
  return { rejectUnauthorized: true };
}

/** The connection string: DATABASE_URL, or the variables set by Vercel's Postgres (Neon) integration. */
export function databaseUrl(): string | undefined {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.POSTGRES_PRISMA_URL || undefined;
}

function makePool(): Pool {
  const url = databaseUrl();
  if (!url) throw new Error("DATABASE_URL is not configured");
  const cleaned = url.replace(/([?&])sslmode=[^&]*&?/, "$1").replace(/[?&]$/, "");
  const p = new Pool({
    connectionString: cleaned,
    max: Number(process.env.DATABASE_POOL_MAX ?? 3),
    idleTimeoutMillis: 10_000,
    ssl: sslConfig(url),
  });
  // An idle client error (e.g. database restart) must not crash the process.
  p.on("error", (e) => console.error("db pool error", (e as { code?: string }).code ?? "unknown"));
  return p;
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
