"use client";

import { useActionState } from "react";
import { Submit } from "../../components/form.tsx";
import { EMPTY_FORM } from "../../lib/forms.ts";
import { logIn } from "../../server/actions.ts";

export function LoginForm() {
  const [state, action] = useActionState(logIn, EMPTY_FORM);
  return (
    <form action={action} className="stack">
      <div className="field">
        <label htmlFor="username">Username</label>
        <div className="input">
          <input
            id="username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            defaultValue={state.values.username}
            required
          />
        </div>
      </div>
      <div className="field">
        <label htmlFor="password">Password</label>
        <div className="input">
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </div>
      </div>
      <p className="error" role="alert">
        {state.errors.form}
      </p>
      <Submit busy="Logging in">Log in</Submit>
    </form>
  );
}
