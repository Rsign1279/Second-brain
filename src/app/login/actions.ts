"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { timingSafeEqual } from "node:crypto";
import { authMode, makeTestSession, ownerEmail, supabaseServer, TEST_COOKIE } from "@/lib/auth";

export type LoginState = { error?: string; info?: string };

function same(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function signIn(_: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };
  if (authMode() === "test") {
    if (!same(email, ownerEmail()) || !same(password, process.env.TEST_OWNER_PASSWORD ?? "")) return { error: "Invalid email or password." };
    (await cookies()).set(TEST_COOKIE, makeTestSession({ id: process.env.TEST_OWNER_ID!, email }), { httpOnly: true, sameSite: "lax", path: "/", secure: false });
    redirect("/");
  }
  // Non-owner emails get the same generic error and never reach Supabase.
  if (email !== ownerEmail()) return { error: "Invalid email or password." };
  const sb = await supabaseServer();
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) return { error: "Invalid email or password." };
  redirect("/");
}

export async function sendLink(_: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const generic = { info: "If that address belongs to the owner, a sign-in link is on its way." };
  if (!email) return { error: "Enter your email." };
  if (authMode() === "test" || email !== ownerEmail()) return generic;
  // Never derive the redirect from the request's Host header.
  const origin = process.env.SITE_URL;
  if (!origin) return { error: "Sign-in links are not configured (SITE_URL)." };
  const sb = await supabaseServer();
  await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: `${origin}/auth/callback` } });
  return generic;
}
