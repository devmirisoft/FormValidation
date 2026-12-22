import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { buttonClass } from "@/src/components/ui/Button";
import { pageSubtitle, sectionHeading } from "@/src/components/ui/styles";
import { Settings } from "lucide-react";
import { getCurrentUser } from "@/src/lib/auth";
import { db } from "@/src/lib/db";
import { addDays, todayIst } from "@/src/modules/reports/dates";
import { readDraft } from "@/src/modules/request-form/schema";
import { scopedProject } from "../access";
import { taxTypeFor } from "../gst";
import { customerBalance, getCompanySettings, isInternal } from "../queries";
import { linesFromRequest, type LineDraft } from "../schema";
import { QuotationForm } from "./QuotationForm";

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const str = (v: { toString(): string } | null) => (v === null ? "" : v.toString());

/** New quotation (prefilled from the signed request) or a draft being edited. Staff and admins only. */
export async function QuotationBuilder({ projectId, quotationId }: { projectId: string; quotationId: string | null }) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?callbackUrl=/projects/${projectId}/accounts`);
  if (!isInternal(user)) notFound(); // customers (and the QC Head) never build quotations
  const project = await scopedProject(user, projectId);
  if (!project) notFound();
  const back = `/projects/${project.id}/accounts`;

  const [settings, draft, live] = await Promise.all([
    getCompanySettings(),
    quotationId
      ? db.quotation.findFirst({ where: { id: quotationId, projectId: project.id }, include: { lines: { orderBy: { sortOrder: "asc" } } } })
      : null,
    quotationId
      ? null
      : db.quotation.findFirst({ where: { projectId: project.id, status: { notIn: ["CANCELLED", "SUPERSEDED"] } }, select: { id: true, status: true } }),
  ]);
  if (quotationId && !draft) notFound();
  // Only drafts are edited; a sent quotation opens read-only and is revised from there.
  if (draft && draft.status !== "DRAFT") redirect(`${back}/quotation/${draft.id}`);
  if (live) redirect(live.status === "DRAFT" ? `${back}/quotation/${live.id}/edit` : `${back}/quotation/${live.id}`);

  const heading = draft ? `Edit quotation ${draft.number} v${draft.version}` : "New quotation";
  const header = (
    <div className="mb-6">
      <h2 className={sectionHeading}>{heading}</h2>
      <p className={`mt-1 ${pageSubtitle}`}>{project.customer.name}{project.testProductName ? ` · ${project.testProductName}` : ""}</p>
    </div>
  );

  if (!settings) {
    return (
      <>
        {header}
        <EmptyState
          icon={Settings}
          title="Company settings are missing"
          description="Quotations print Omsons' GSTIN, bank details and terms, and use its GST rate. An admin needs to fill them in first."
          action={user.role === "ADMIN" ? <Link href="/settings/company" className={buttonClass("secondary")}>Open company settings</Link> : undefined}
        />
      </>
    );
  }
  if (!draft && (!project.requestForm?.signedAt || project.requestForm.status === "CANCELLED")) redirect(back);

  const lines: LineDraft[] = draft
    ? draft.lines.map((l) => ({
        description: l.description,
        study: l.study ?? "",
        filterSize: l.filterSize ?? "",
        quantity: l.quantity.toString(),
        unitPrice: l.unitPrice.toString(),
        discountPct: str(l.discountPct),
      }))
    : linesFromRequest(readDraft(project.requestForm?.currentRevision?.data));
  const { paymentTerms, creditLimit } = project.customer;
  const credit = paymentTerms === "CREDIT" && creditLimit ? { limit: creditLimit.toString(), outstanding: (await customerBalance(project.customer.id)).toString() } : null;

  return (
    <>
      {header}
      <QuotationForm
        projectId={project.id}
        quotationId={draft?.id ?? null}
        initial={{
          lines: lines.length ? lines : [{ description: "", study: "", filterSize: "", quantity: "1", unitPrice: "", discountPct: "" }],
          validUntil: draft ? ymd(draft.validUntil) : addDays(todayIst(), settings.quotationValidityDays),
          terms: draft?.terms ?? settings.defaultTerms,
          internalNote: draft?.internalNote ?? "",
        }}
        taxType={taxTypeFor(project.customer, settings.state)}
        gstRate={settings.gstRate.toString()}
        credit={credit}
        cancelHref={draft ? `${back}/quotation/${draft.id}` : back}
      />
    </>
  );
}
