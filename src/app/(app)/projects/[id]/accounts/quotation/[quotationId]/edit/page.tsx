import { PageTransition } from "@/src/components/ui/PageTransition";
import { Loading } from "@/src/modules/customers/components/Loading";
import { QuotationBuilder } from "@/src/modules/accounts/components/QuotationBuilder";

export default function Page(props: PageProps<"/projects/[id]/accounts/quotation/[quotationId]/edit">) {
  return (
    <PageTransition fallback={<Loading label="Loading quotation…" />}>
      {props.params.then(({ id, quotationId }) => <QuotationBuilder projectId={id} quotationId={quotationId} />)}
    </PageTransition>
  );
}
