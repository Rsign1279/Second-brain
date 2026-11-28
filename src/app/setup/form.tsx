"use client";

import { useActionState } from "react";
import { setup, type SetupState } from "./actions";
import { btn, input, label } from "@/components/ui";

export function SetupForm() {
  const [state, action, pending] = useActionState<SetupState, FormData>(setup, {});
  return (
    <form action={action} className="space-y-3">
      <input type="text" name="username" autoComplete="username" value="owner" readOnly hidden />
      <div>
        <label htmlFor="code" className={label}>Setup code (the SETUP_CODE you chose when deploying)</label>
        <input id="code" name="code" type="password" required className={input} />
      </div>
      <div>
        <label htmlFor="password" className={label}>Choose your password (min. 12 characters)</label>
        <input id="password" name="password" type="password" autoComplete="new-password" minLength={12} required className={input} />
      </div>
      <div>
        <label htmlFor="confirm" className={label}>Confirm password</label>
        <input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={12} required className={input} />
      </div>
      {state.error ? <p role="alert" className="text-bad">{state.error}</p> : null}
      <button className={`${btn.primary} w-full`} disabled={pending}>{pending ? "Setting up…" : "Create my Second Brain"}</button>
    </form>
  );
}
