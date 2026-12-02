"use client";

import Link from "next/link";
import { useActionState, useState, type KeyboardEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/src/components/ui/Button";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { focusRing, iconProps, input, label, pageSubtitle, pageTitle, textLink } from "@/src/components/ui/styles";
import { login, type LoginState } from "@/src/modules/auth/actions";

const initial: LoginState = { error: null };

export function LoginForm({ callbackUrl }: { callbackUrl: string }) {
  const [state, action, pending] = useActionState(login, initial);
  // Controlled so the username survives React resetting the form after a failed attempt.
  const [identifier, setIdentifier] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => setCapsLock(e.getModifierState("CapsLock"));
  const describedBy = (...ids: (string | false)[]) => ids.filter(Boolean).join(" ") || undefined;
  const error = state.error ? "login-error" : false;

  return (
    <form action={action} className="space-y-5" noValidate>
      <div>
        <h1 className={pageTitle}>Sign in</h1>
        <p className={`${pageSubtitle} mt-1`}>Omsons Filter Validation</p>
      </div>
      <input type="hidden" name="callbackUrl" value={callbackUrl} />

      <div>
        <label htmlFor="identifier" className={label}>Username or email</label>
        <input
          id="identifier"
          name="identifier"
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus
          required
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          aria-invalid={state.error ? true : undefined}
          aria-describedby={describedBy(error)}
          className={input}
        />
      </div>

      <div>
        <div className="mb-1.5 flex items-baseline justify-between gap-2">
          <label htmlFor="password" className="text-sm font-medium text-slate-700">Password</label>
          <Link href="/forgot-password" className={`${textLink} text-sm`}>Forgot password?</Link>
        </div>
        <div className="relative">
          <input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            required
            onKeyDown={onKey}
            onKeyUp={onKey}
            onBlur={() => setCapsLock(false)}
            aria-invalid={state.error ? true : undefined}
            aria-describedby={describedBy(error, capsLock && "caps-warning")}
            className={`${input} pr-10`}
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-pressed={showPassword}
            aria-controls="password"
            className={`absolute inset-y-0 right-0 flex w-9 items-center justify-center rounded-r-control text-slate-500 hover:text-slate-700 ${focusRing}`}
          >
            {showPassword ? <EyeOff {...iconProps} /> : <Eye {...iconProps} />}
          </button>
        </div>
        <div aria-live="polite" className="mt-1.5 empty:mt-0">
          {capsLock && (
            <InlineMessage id="caps-warning" tone="warning" size="xs">Caps Lock is on.</InlineMessage>
          )}
        </div>
      </div>

      {state.error && <InlineMessage id="login-error" tone="danger">{state.error}</InlineMessage>}

      <Button type="submit" variant="primary" pending={pending} className="w-full">
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
