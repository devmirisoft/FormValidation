import { Suspense } from "react";
import { Loading } from "@/src/modules/customers/components/Loading";
import { QuotationBuilder } from "@/src/modules/accounts/components/QuotationBuilder";

export default function Page(props: PageProps<"/projects/[id]/accounts/quotation/[quotationId]/edit">) {
  return (
    <Suspense fallback={<Loading label="Loading quotation…" />}>
      {props.params.then(({ id, quotationId }) => <QuotationBuilder projectId={id} quotationId={quotationId} />)}
    </Suspense>
  );
}
