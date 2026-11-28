"use client";

import { useActionState } from "react";
import { signIn, type LoginState } from "./actions";
import { btn, input, label } from "@/components/ui";

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(signIn, {});
  return (
    <form action={action} className="space-y-3">
      {/* Hidden username helps password managers save the single owner login. */}
      <input type="text" name="username" autoComplete="username" value="owner" readOnly hidden />
      <div>
        <label htmlFor="password" className={label}>Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required autoFocus className={input} />
      </div>
      {state.error ? <p role="alert" className="text-bad">{state.error}</p> : null}
      <button className={`${btn.primary} w-full`} disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}
