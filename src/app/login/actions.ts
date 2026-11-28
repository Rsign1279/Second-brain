"use server";

import { redirect } from "next/navigation";
import { login } from "@/lib/auth";

export type LoginState = { error?: string };

export async function signIn(_: LoginState, form: FormData): Promise<LoginState> {
  const password = String(form.get("password") ?? "");
  if (!password) return { error: "Enter your password." };
  const result = await login(password);
  if (result === "locked") return { error: "Too many attempts. Wait 15 minutes and try again." };
  if (result !== "ok") return { error: "Incorrect password." };
  redirect("/");
}
