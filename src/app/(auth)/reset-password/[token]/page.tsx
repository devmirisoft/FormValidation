import { Suspense } from "react";
import { TokenPasswordPage } from "@/src/modules/auth/components/TokenPasswordPage";

export default function ResetPasswordPage(props: PageProps<"/reset-password/[token]">) {
  return (
    <Suspense fallback={<p className="text-sm text-slate-500">Checking link…</p>}>
      <TokenPasswordPage params={props.params} type="RESET" />
    </Suspense>
  );
}
