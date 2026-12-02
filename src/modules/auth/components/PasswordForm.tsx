"use client";

import { useActionState, useState } from "react";
import { Circle, CircleCheck } from "lucide-react";
import { Button } from "@/src/components/ui/Button";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { iconProps, input, label } from "@/src/components/ui/styles";
import type { PasswordFormState } from "../actions";
import { passwordChecks, type PasswordIdentity } from "../schema";

type Props = {
  token: string;
  identity: PasswordIdentity;
  action: (prev: PasswordFormState, formData: FormData) => Promise<PasswordFormState>;
  submitLabel: string;
};

const initial: PasswordFormState = { error: null };

export function PasswordForm({ token, identity, action, submitLabel }: Props) {
  const [state, formAction, pending] = useActionState(action, initial);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");

  const checks = [
    ...passwordChecks(password, identity),
    { id: "match", label: "Both passwords match", ok: confirm.length > 0 && password === confirm },
  ];
  const describedBy = ["password-rules", state.error && "password-error"].filter(Boolean).join(" ");

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="username" value={identity.username} autoComplete="username" readOnly />
      <div>
        <label htmlFor="password" className={label}>New password</label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          autoFocus
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-invalid={state.error ? true : undefined}
          aria-describedby={describedBy}
          className={input}
        />
      </div>
      <div>
        <label htmlFor="confirm" className={label}>Confirm new password</label>
        <input
          id="confirm"
          name="confirm"
          type="password"
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          aria-invalid={confirm.length > 0 && password !== confirm ? true : undefined}
          aria-describedby="password-rules"
          className={input}
        />
      </div>

      <ul id="password-rules" aria-label="Password rules" className="space-y-1.5 text-sm">
        {checks.map((c) => (
          <li key={c.id} className={`flex items-center gap-2 ${c.ok ? "text-success" : "text-slate-500"}`}>
            {c.ok ? <CircleCheck {...iconProps} /> : <Circle {...iconProps} />}
            {c.label}
            <span className="sr-only">{c.ok ? "(met)" : "(not met)"}</span>
          </li>
        ))}
      </ul>

      {state.error && <InlineMessage id="password-error" tone="danger">{state.error}</InlineMessage>}
      <Button type="submit" variant="primary" pending={pending} className="w-full">
        {pending ? "Saving…" : submitLabel}
      </Button>
    </form>
  );
}
