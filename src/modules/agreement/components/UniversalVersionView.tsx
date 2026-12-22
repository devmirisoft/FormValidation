import Link from "next/link";
import { FilePen, History } from "lucide-react";
import { Badge } from "@/src/components/ui/Badge";
import { buttonClass } from "@/src/components/ui/Button";
import { pageSubtitle, pageTitle, iconProps } from "@/src/components/ui/styles";
import type { UniversalAgreementStatus } from "@/src/generated/prisma/enums";
import { formatDate } from "@/src/modules/dashboard/admin/types";
import { renderAgreementHtml } from "../html";
import { UNIVERSAL_FIELDS, UNIVERSAL_STATUS_LABELS } from "../universal";
import { AgreementDocument } from "./AgreementDocument";
import { CreateDraftButton } from "./UniversalEditor";

type Version = {
  id: string;
  version: number;
  status: UniversalAgreementStatus;
  bodyHtml: string;
  publishedAt: Date | null;
  retiredAt: Date | null;
  publishedBy: { name: string } | null;
};

/**
 * One universal version, read-only (fields show as «label»: no customer is chosen), with what can be done next:
 * open the draft in progress, or start one from this version ("Edit" on the published one).
 */
export function UniversalVersionView({ v, draftVersion }: { v: Version; draftVersion: number | null }) {
  const meta = [
    v.publishedAt && `Published by ${v.publishedBy?.name ?? "—"} on ${formatDate(v.publishedAt)}`,
    v.retiredAt && `Retired on ${formatDate(v.retiredAt)}`,
  ].filter(Boolean);
  return (
    <>
      <header className="mt-4 mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className={pageTitle}>Universal agreement · Version {v.version}</h1>
            <Badge tone={v.status === "PUBLISHED" ? "success" : "neutral"}>{UNIVERSAL_STATUS_LABELS[v.status]}</Badge>
          </div>
          <p className={`${pageSubtitle} mt-1 tabular-nums`}>{meta.length ? meta.join(" · ") : "Not published yet"}</p>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <Link href="/customers/agreement/history" className={buttonClass("ghost")}>
            <History {...iconProps} />
            Version history
          </Link>
          {v.status === "DRAFT" || draftVersion !== null ? (
            <Link href="/customers/agreement" className={buttonClass(v.status === "DRAFT" ? "primary" : "secondary")}>
              <FilePen {...iconProps} />
              {v.status === "DRAFT" ? "Open in editor" : `Open draft (version ${draftVersion})`}
            </Link>
          ) : (
            <CreateDraftButton fromId={v.id} label={v.status === "PUBLISHED" ? "Edit" : "Create draft from this version"} />
          )}
        </div>
      </header>
      <div className="rounded-card bg-slate-100 p-4 sm:p-6">
        <AgreementDocument html={renderAgreementHtml(v.bodyHtml, null, "placeholders", UNIVERSAL_FIELDS).html} signatures={[]} />
      </div>
    </>
  );
}
