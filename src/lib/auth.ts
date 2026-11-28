import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { pool } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";

/**
 * Built-in single-owner authentication. There is exactly one account (the row in
 * app_owner); its scrypt password hash lives in the database. A session is an
 * HMAC-signed cookie bound to the owner's session_version, so changing the
 * password signs out every other session.
 */
export type Owner = { id: string };

export const SESSION_COOKIE = "sb_session";
const SESSION_DAYS = 30;

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET (≥32 chars) is not configured");
  return s;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function makeSession(id: string, version: number, ttlSeconds = SESSION_DAYS * 86400): string {
  const payload = Buffer.from(JSON.stringify({ id, v: version, exp: Math.floor(Date.now() / 1000) + ttlSeconds })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function readSession(token: string | undefined): { id: string; v: number } | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(payload));
  const got = Buffer.from(sig);
  if (expected.length !== got.length || !timingSafeEqual(expected, got)) return null;
  try {
    const d = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (typeof d.exp !== "number" || d.exp < Date.now() / 1000 || typeof d.id !== "string" || typeof d.v !== "number") return null;
    return { id: d.id, v: d.v };
  } catch {
    return null;
  }
}

async function ownerRow(): Promise<{ owner_id: string; password_hash: string | null; session_version: number } | null> {
  // app_owner holds auth configuration only (no knowledge); read with the app's own connection.
  const { rows } = await pool().query(`select owner_id, password_hash, session_version from app_owner limit 1`);
  return rows[0] ?? null;
}

/** Returns the signed-in owner, or null. */
export async function currentOwner(): Promise<Owner | null> {
  const s = readSession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!s) return null;
  const row = await ownerRow();
  if (!row || row.owner_id !== s.id || row.session_version !== s.v) return null;
  return { id: row.owner_id };
}

export async function requireOwner(): Promise<Owner> {
  const o = await currentOwner();
  if (!o) redirect("/login");
  return o;
}

/** For route handlers: returns the owner or a 401 response. */
export async function apiOwner(): Promise<Owner | Response> {
  const o = await currentOwner();
  return o ?? Response.json({ error: "unauthorized" }, { status: 401, headers: { "cache-control": "no-store" } });
}

async function clientKey(): Promise<string> {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "unknown";
  return createHash("sha256").update(`${secret()}:${ip}`).digest("hex").slice(0, 32);
}

const WINDOW = "15 minutes";
const MAX_PER_CLIENT = 8;
const MAX_GLOBAL = 60;

/** Verifies the password with rate limiting; on success sets the session cookie. */
export async function login(password: string): Promise<"ok" | "invalid" | "locked"> {
  const client = await clientKey();
  const p = pool();
  const { rows } = await p.query(
    `select count(*) filter (where client = $1)::int as mine, count(*)::int as total
     from login_attempts where not ok and at > now() - $2::interval`, [client, WINDOW]);
  if (rows[0].mine >= MAX_PER_CLIENT || rows[0].total >= MAX_GLOBAL) return "locked";
  const row = await ownerRow();
  const ok = await verifyPassword(password, row?.password_hash);
  await p.query(`insert into login_attempts (client, ok) values ($1, $2)`, [client, ok]);
  await p.query(`delete from login_attempts where at < now() - interval '7 days'`);
  if (!ok || !row) return "invalid";
  (await cookies()).set(SESSION_COOKIE, makeSession(row.owner_id, row.session_version), {
    httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production", maxAge: SESSION_DAYS * 86400,
  });
  return "ok";
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** Changes the password after re-verifying the current one; signs out all other sessions. */
export async function changePassword(owner: Owner, current: string, next: string): Promise<"ok" | "wrong" | "weak"> {
  if (next.length < 12) return "weak";
  const row = await ownerRow();
  if (!row || row.owner_id !== owner.id || !(await verifyPassword(current, row.password_hash))) return "wrong";
  const hash = await hashPassword(next);
  const { rows } = await pool().query(
    `update app_owner set password_hash=$1, password_updated_at=now(), session_version=session_version+1
     where owner_id=$2 returning session_version`, [hash, owner.id]);
  (await cookies()).set(SESSION_COOKIE, makeSession(owner.id, rows[0].session_version), {
    httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production", maxAge: SESSION_DAYS * 86400,
  });
  return "ok";
}
