import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/src/lib/auth";
import { Loading } from "@/src/modules/customers/components/Loading";
import { isYmd, todayIst } from "@/src/modules/reports/dates";
import { StatementDocument } from "@/src/modules/accounts/components/StatementDocument";
import { getCompanySettings, getLedger } from "@/src/modules/accounts/queries";

type Props = PageProps<"/accounts/ledger/[customerId]/statement">;

/** The statement as printed; the PDF route renders this page. */
export default function Page(props: Props) {
  return (
    <Suspense fallback={<Loading label="Preparing the statement…" />}>
      <Statement params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Statement({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { customerId } = await params;
  const sp = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?callbackUrl=/accounts/ledger/${customerId}`);
  const ymd = (k: string) => (typeof sp[k] === "string" && isYmd(sp[k]) ? (sp[k] as string) : null);
  let from = ymd("from");
  let to = ymd("to");
  if (from && to && from > to) [from, to] = [to, from];
  const [ledger, company] = await Promise.all([getLedger(user, customerId, { from, to }), getCompanySettings()]);
  if (!ledger) notFound();
  return (
    <div className="px-4 py-8 sm:px-6 print:p-0">
      <StatementDocument company={company} ledger={ledger} from={from} to={to} today={todayIst()} />
    </div>
  );
}
