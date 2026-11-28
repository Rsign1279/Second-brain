import { randomUUID } from "node:crypto";
import { pool } from "@/lib/db";
import { secretOk } from "@/lib/machine-auth";
import { migrate } from "@/lib/migrate";
import { hashPassword } from "@/lib/password";

/**
 * One-time deployment setup, gated by MIGRATION_SECRET (invisible otherwise):
 * applies pending database migrations and, only if no owner exists yet,
 * creates the single owner with the supplied initial password.
 * It can never replace or change an existing owner.
 */
export async function POST(req: Request) {
  if (!secretOk(req)) return Response.json({ error: "not found" }, { status: 404 });
  let body: { password?: unknown } = {};
  try { body = await req.json(); } catch { /* migrations only */ }
  const client = await pool().connect();
  try {
    const result = await migrate(client);
    let owner: "created" | "exists" | "none" = "none";
    const existing = await client.query(`select 1 from app_owner limit 1`);
    if (existing.rowCount) owner = "exists";
    else if (typeof body.password === "string" && body.password.length >= 16) {
      await client.query(`insert into app_owner (owner_id, password_hash, password_updated_at) values ($1, $2, now())`,
        [randomUUID(), await hashPassword(body.password)]);
      owner = "created";
    }
    return Response.json({ ...result, owner }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return Response.json({ error: (e as Error).message.slice(0, 300) }, { status: 500 });
  } finally {
    client.release();
  }
}
