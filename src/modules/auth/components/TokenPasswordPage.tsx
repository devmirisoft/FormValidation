import Link from "next/link";
import { connection } from "next/server";
import { Link2Off } from "lucide-react";
import { buttonClass } from "@/src/components/ui/Button";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { pageSubtitle, pageTitle } from "@/src/components/ui/styles";
import { findValidToken } from "@/src/lib/tokens";
import { resetPassword, setPassword } from "../actions";
import { tokenSchema } from "../schema";
import { PasswordForm } from "./PasswordForm";

const COPY = {
  INVITE: { title: "Set your password", intro: "Choose a password to activate your account.", submit: "Set password", action: setPassword },
  RESET: { title: "Choose a new password", intro: "This signs you out on every other device.", submit: "Update password", action: resetPassword },
};

/** Shared body of /set-password/[token] and /reset-password/[token]. */
export async function TokenPasswordPage({ params, type }: { params: Promise<{ token: string }>; type: "INVITE" | "RESET" }) {
  await connection();
  const { token } = await params;
  const valid = tokenSchema.safeParse(token);
  const user = valid.success ? await findValidToken(valid.data, type) : null;
  const copy = COPY[type];

  if (!user) {
    return (
      <div role="alert" className="-mx-8 -my-4">
        <EmptyState
          icon={Link2Off}
          title="This link has expired or was already used."
          description="Request a new link and we'll email it to you."
          action={
            <Link href="/forgot-password" className={buttonClass("primary")}>
              Request a new reset link
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className={pageTitle}>{copy.title}</h1>
        <p className={`${pageSubtitle} mt-1`}>
          {copy.intro} Account: <span className="font-medium text-slate-700">{user.username}</span>
        </p>
      </div>
      <PasswordForm token={token} identity={{ username: user.username, email: user.email }} action={copy.action} submitLabel={copy.submit} />
    </div>
  );
}
