import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createHmac, timingSafeEqual } from "node:crypto";
import { createServerClient } from "@supabase/ssr";

export type Owner = { id: string; email: string };

export const TEST_COOKIE = "sb_test_session";

/**
 * Test auth exists only so automated tests can run without a live Supabase
 * project. It is refused on Vercel and unless ALLOW_TEST_AUTH=1 is set.
 */
export function authMode(): "supabase" | "test" {
  const mode = process.env.AUTH_MODE === "test" ? "test" : "supabase";
  if (mode === "test" && (process.env.VERCEL || process.env.ALLOW_TEST_AUTH !== "1")) {
    throw new Error("AUTH_MODE=test is not permitted in this environment");
  }
  return mode;
}

export function ownerEmail(): string {
  const e = (authMode() === "test" ? process.env.TEST_OWNER_EMAIL : process.env.OWNER_EMAIL) ?? "";
  if (!e) throw new Error("OWNER_EMAIL is not configured");
  return e.toLowerCase();
}

/** The app never uses a browser Supabase client, so session cookies can be HttpOnly and Secure. */
export function hardenCookie<T extends object | undefined>(options: T): T {
  return { ...(options ?? {}), httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" } as T;
}

export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, hardenCookie(options));
        } catch {
          // Called from a Server Component; proxy.ts refreshes cookies instead.
        }
      },
    },
  });
}

function sign(payload: string): string {
  const secret = process.env.TEST_AUTH_SECRET;
  if (!secret || secret.length < 16) throw new Error("TEST_AUTH_SECRET missing");
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function makeTestSession(owner: Owner, ttlSeconds = 3600): string {
  const payload = Buffer.from(JSON.stringify({ ...owner, exp: Math.floor(Date.now() / 1000) + ttlSeconds })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function readTestSession(token: string | undefined): Owner | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(payload));
  const got = Buffer.from(sig);
  if (expected.length !== got.length || !timingSafeEqual(expected, got)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (typeof data.exp !== "number" || data.exp < Date.now() / 1000) return null;
    return { id: String(data.id), email: String(data.email) };
  } catch {
    return null;
  }
}

/** Returns the signed-in owner, or null. Non-owner accounts are treated as signed out. */
export async function currentOwner(): Promise<Owner | null> {
  const mode = authMode();
  let user: Owner | null = null;
  if (mode === "test") {
    const store = await cookies();
    user = readTestSession(store.get(TEST_COOKIE)?.value);
  } else {
    const sb = await supabaseServer();
    const { data } = await sb.auth.getUser();
    if (data.user?.email && data.user.email_confirmed_at) user = { id: data.user.id, email: data.user.email };
    // When configured, the owner's Supabase user id must match too (RLS enforces the same id).
    const ownerId = process.env.OWNER_USER_ID;
    if (user && ownerId && user.id !== ownerId) return null;
  }
  if (!user) return null;
  if (user.email.toLowerCase() !== ownerEmail()) return null;
  return user;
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
