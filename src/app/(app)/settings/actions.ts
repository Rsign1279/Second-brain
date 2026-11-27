"use server";

import { authMode, requireOwner, supabaseServer } from "@/lib/auth";

export type PasswordState = { ok?: boolean; error?: string };

export async function changePassword(_: PasswordState, f: FormData): Promise<PasswordState> {
  await requireOwner();
  if (authMode() !== "supabase") return { error: "Password is managed by environment configuration in test mode." };
  const pw = String(f.get("password") ?? "");
  const confirm = String(f.get("confirm") ?? "");
  if (pw.length < 12) return { error: "Use at least 12 characters." };
  if (pw !== confirm) return { error: "The two passwords do not match." };
  const sb = await supabaseServer();
  const { error } = await sb.auth.updateUser({ password: pw });
  if (error) return { error: error.message };
  return { ok: true };
}
