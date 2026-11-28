"use server";

import { changePassword as change, requireOwner } from "@/lib/auth";

export type PasswordState = { ok?: boolean; error?: string };

export async function changePassword(_: PasswordState, f: FormData): Promise<PasswordState> {
  const owner = await requireOwner();
  const current = String(f.get("current") ?? "");
  const pw = String(f.get("password") ?? "");
  const confirm = String(f.get("confirm") ?? "");
  if (pw.length < 12) return { error: "Use at least 12 characters." };
  if (pw !== confirm) return { error: "The two new passwords do not match." };
  const r = await change(owner, current, pw);
  if (r === "wrong") return { error: "The current password is incorrect." };
  if (r === "weak") return { error: "Use at least 12 characters." };
  return { ok: true };
}
