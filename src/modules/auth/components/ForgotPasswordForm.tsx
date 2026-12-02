"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/src/components/ui/Button";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { input, label, pageSubtitle, pageTitle, textLink } from "@/src/components/ui/styles";
import { requestReset, type ResetRequestState } from "../actions";

const initial: ResetRequestState = { sent: false, error: null };

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState(requestReset, initial);

  return (
    <div className="space-y-5">
      <div>
        <h1 className={pageTitle}>Reset your password</h1>
        {!state.sent && (
          <p className={`${pageSubtitle} mt-1`}>Enter your username or email and we&apos;ll email you a reset link.</p>
        )}
      </div>
      {state.sent ? (
        <div role="status">
          <InlineMessage tone="success">
            If an account exists for that username or email, we&apos;ve sent a reset link. It expires in 30 minutes.
          </InlineMessage>
        </div>
      ) : (
        <form action={action} className="space-y-5" noValidate>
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
              aria-invalid={state.error ? true : undefined}
              aria-describedby={state.error ? "forgot-error" : undefined}
              className={input}
            />
            {state.error && (
              <div className="mt-1.5">
                <InlineMessage id="forgot-error" tone="danger" size="xs">{state.error}</InlineMessage>
              </div>
            )}
          </div>
          <Button type="submit" variant="primary" pending={pending} className="w-full">
            {pending ? "Sending…" : "Send reset link"}
          </Button>
        </form>
      )}
      <p className="text-center text-sm">
        <Link href="/login" className={textLink}>Back to sign in</Link>
      </p>
    </div>
  );
}
