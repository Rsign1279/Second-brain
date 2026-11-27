"use client";

import { useActionState } from "react";
import { sendLink, signIn, type LoginState } from "./actions";
import { btn, input, label } from "@/components/ui";

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(signIn, {});
  const [linkState, linkAction, linkPending] = useActionState<LoginState, FormData>(sendLink, {});
  return (
    <div className="space-y-6">
      <form action={action} className="space-y-3">
        <div>
          <label htmlFor="email" className={label}>Email</label>
          <input id="email" name="email" type="email" autoComplete="username" required className={input} />
        </div>
        <div>
          <label htmlFor="password" className={label}>Password</label>
          <input id="password" name="password" type="password" autoComplete="current-password" required className={input} />
        </div>
        {state.error ? <p role="alert" className="text-bad">{state.error}</p> : null}
        <button className={`${btn.primary} w-full`} disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
      </form>
      <form action={linkAction} className="space-y-2 border-t border-line pt-5">
        <label htmlFor="link-email" className={label}>No password yet? Email me a one-time sign-in link</label>
        <div className="flex gap-2">
          <input id="link-email" name="email" type="email" autoComplete="email" required className={input} />
          <button className={btn.secondary} disabled={linkPending}>Send link</button>
        </div>
        {linkState.info ? <p className="text-muted">{linkState.info}</p> : null}
        {linkState.error ? <p className="text-bad">{linkState.error}</p> : null}
      </form>
    </div>
  );
}
