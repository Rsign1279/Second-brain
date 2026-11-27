"use client";

import { useActionState } from "react";
import { btn, input, label } from "@/components/ui";
import { changePassword, type PasswordState } from "./actions";

export function PasswordForm({ disabled }: { disabled: boolean }) {
  const [state, action, pending] = useActionState<PasswordState, FormData>(changePassword, {});
  return (
    <form action={action} className="max-w-sm space-y-3">
      <div>
        <label htmlFor="pw" className={label}>New password (min. 12 characters)</label>
        <input id="pw" name="password" type="password" autoComplete="new-password" minLength={12} required disabled={disabled} className={input} />
      </div>
      <div>
        <label htmlFor="pw2" className={label}>Confirm new password</label>
        <input id="pw2" name="confirm" type="password" autoComplete="new-password" minLength={12} required disabled={disabled} className={input} />
      </div>
      <button className={btn.primary} disabled={disabled || pending}>{pending ? "Updating…" : "Change password"}</button>
      <div aria-live="polite">
        {state.error ? <p className="text-bad">{state.error}</p> : null}
        {state.ok ? <p className="text-ok">Password updated.</p> : null}
      </div>
    </form>
  );
}
