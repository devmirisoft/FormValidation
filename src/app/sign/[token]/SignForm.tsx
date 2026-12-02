"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Mail, PenLine } from "lucide-react";
import { Button } from "@/src/components/ui/Button";
import { FieldRow, fieldProps } from "@/src/components/ui/FieldRow";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { iconProps, input } from "@/src/components/ui/styles";
import { sendSignCode, signWithCode } from "@/src/modules/request-form/actions";

/** Step 1: email a code. Step 2: enter it to sign. */
export function SignForm({ token, maskedEmail }: { token: string; maskedEmail: string }) {
  const router = useRouter();
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [sending, startSend] = useTransition();
  const [signing, startSign] = useTransition();

  const send = () =>
    startSend(async () => {
      const r = await sendSignCode(token);
      if (r.ok) {
        setSent(true);
        setCodeError(null);
        setMessage({ tone: "success", text: r.message ?? "Code sent." });
      } else setMessage({ tone: "danger", text: r.error ?? "The code couldn't be sent. Try again." });
    });

  const sign = () =>
    startSign(async () => {
      const r = await signWithCode({ token, code });
      if (r.ok) return router.refresh();
      setCodeError(r.fieldErrors?.code ?? null);
      setMessage(r.error ? { tone: "danger", text: r.error } : null);
    });

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-700">
        We&apos;ll email a 6-digit code to <span className="font-medium text-slate-900">{maskedEmail}</span>. Entering it signs this request with
        your name, the date and time, and an OTP verified mark.
      </p>
      {message && <InlineMessage tone={message.tone}>{message.text}</InlineMessage>}
      {!sent ? (
        <Button variant="primary" pending={sending} icon={<Mail {...iconProps} />} onClick={send}>
          Send code
        </Button>
      ) : (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            sign();
          }}
          className="space-y-4"
        >
          <FieldRow id="code" label="6-digit code" required error={codeError ?? undefined} className="max-w-48">
            <input
              {...fieldProps("code", codeError ?? undefined)}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              className={`${input} tracking-[0.3em] tabular-nums`}
            />
          </FieldRow>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="primary" pending={signing} icon={<PenLine {...iconProps} />} disabled={code.length !== 6}>
              Sign request
            </Button>
            <Button variant="ghost" pending={sending} onClick={send}>
              Send a new code
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
