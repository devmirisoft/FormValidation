import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Toast } from "@/src/components/ui/Toast";
import { getCurrentUser } from "@/src/lib/auth";
import { safeCallbackUrl } from "@/src/modules/auth/schema";
import { LoginForm } from "./LoginForm";

const NOTICES: Record<string, string> = {
  "password-set": "Password set. Please sign in.",
  "password-reset": "Password updated. Please sign in.",
};

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <Suspense fallback={<p className="text-sm text-slate-500">Loading…</p>}>
      <Login searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Login({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  if (await getCurrentUser()) redirect("/dashboard");
  const sp = await searchParams;
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const notice = NOTICES[first(sp.status) ?? ""];

  return (
    <>
      <LoginForm callbackUrl={safeCallbackUrl(first(sp.callbackUrl))} />
      {notice && <Toast message={notice} />}
    </>
  );
}
