"use server";

import { redirect } from "next/navigation";
import { firstRunSetup } from "@/lib/auth";

export type SetupState = { error?: string };

export async function setup(_: SetupState, f: FormData): Promise<SetupState> {
  const code = String(f.get("code") ?? "");
  const pw = String(f.get("password") ?? "");
  if (pw !== String(f.get("confirm") ?? "")) return { error: "The two passwords do not match." };
  const r = await firstRunSetup(code, pw);
  if (r === "bad_code") return { error: "That setup code is not correct." };
  if (r === "weak") return { error: "Use at least 12 characters." };
  if (r === "no_code_configured") return { error: "No SETUP_CODE is configured for this deployment." };
  if (r === "exists") redirect("/login");
  redirect("/settings");
}
