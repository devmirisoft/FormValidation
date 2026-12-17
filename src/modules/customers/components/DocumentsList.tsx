import { FileText, TriangleAlert } from "lucide-react";
import { DataTable } from "@/src/components/ui/DataTable";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { card, sectionHeading, textLink } from "@/src/components/ui/styles";
import type { CustomerDocumentType } from "@/src/generated/prisma/enums";
import { formatDate } from "@/src/modules/dashboard/admin/types";
import { DOCUMENT_TYPE_LABELS } from "../options";
import { DocumentUploadForm } from "./DocumentUploadForm";

export type DocumentRow = {
  id: string;
  title: string;
  type: CustomerDocumentType;
  signedOn: Date | null;
  validUntil: Date | null;
  uploadedBy: string;
  createdAt: Date;
  fileName: string;
  /** Short-lived signed URL (lib/storage.ts), made after the scope check. */
  href: string;
};

export function DocumentsList({ docs, customerId, canUpload }: { docs: DocumentRow[]; customerId: string; canUpload: boolean }) {
  const today = new Date();
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return (
    <div className="space-y-8">
      <DataTable
        caption="Customer documents"
        rows={docs}
        rowKey={(d) => d.id}
        noun={["document", "documents"]}
        empty={
          <EmptyState
            icon={FileText}
            title="No documents yet"
            description={canUpload ? "Upload the signed NDA and any other agreements below." : "Omsons hasn't uploaded any documents for you yet."}
          />
        }
        columns={[
          {
            key: "title",
            header: "Title",
            cell: (d) => (
              <a href={d.href} target="_blank" rel="noopener" className={textLink} title={d.fileName}>
                {d.title}
              </a>
            ),
          },
          { key: "type", header: "Type", cell: (d) => DOCUMENT_TYPE_LABELS[d.type] },
          { key: "signedOn", header: "Signed on", align: "right", cell: (d) => (d.signedOn ? formatDate(d.signedOn) : "—") },
          {
            key: "validUntil",
            header: "Valid until",
            align: "right",
            cell: (d) =>
              !d.validUntil ? (
                "—"
              ) : d.validUntil.getTime() < todayUtc ? (
                <span className="inline-flex items-center gap-1 font-medium text-danger">
                  <TriangleAlert size={14} strokeWidth={1.75} aria-hidden /> Expired · {formatDate(d.validUntil)}
                </span>
              ) : (
                formatDate(d.validUntil)
              ),
          },
          { key: "uploadedBy", header: "Uploaded by", cell: (d) => d.uploadedBy },
          { key: "createdAt", header: "Uploaded", align: "right", cell: (d) => formatDate(d.createdAt) },
        ]}
      />
      {canUpload && (
        <section className={`${card} p-5`}>
          <h2 className={sectionHeading}>Upload a document</h2>
          <p className="mt-1 mb-5 text-sm text-slate-500">Signed NDAs and other agreements with this customer.</p>
          <DocumentUploadForm customerId={customerId} />
        </section>
      )}
    </div>
  );
}
