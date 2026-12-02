import Image from "next/image";
import { FilePenLine } from "lucide-react";
import { iconProps, pageTitle } from "@/src/components/ui/styles";
import { formatDate } from "@/src/modules/dashboard/admin/types";
import { revisionLabel } from "../options";

export function RequestFormHeader({ project }: { project?: { number: string; createdAt: string; revisionNo: number } }) {
  return (
    <header className="rounded-t-card border-b border-slate-200 bg-slate-50 px-4 py-6 sm:px-8">
      <div className="flex flex-wrap items-center gap-4">
        <Image src="/omsons-logo.png" alt="Omsons" width={112} height={48} className="h-10 w-auto object-contain" />
        <div>
          <p className="text-sm font-medium text-slate-600">Omsons Glassware Pvt. Ltd.</p>
          <h1 id="request-form-title" className={pageTitle}>Filter validation request form</h1>
        </div>
      </div>
      <dl className="mt-6 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
        <div><dt className="text-slate-600">Request number</dt><dd className="tabular-nums">{project?.number ?? "Unassigned"}</dd></div>
        <div><dt className="text-slate-600">Created date</dt><dd className="tabular-nums">{project ? formatDate(new Date(project.createdAt)) : "On first save"}</dd></div>
        <div><dt className="text-slate-600">Revision</dt><dd className="tabular-nums">{revisionLabel(project?.revisionNo ?? 0)}</dd></div>
        <div>
          <dt className="text-slate-600">Status</dt>
          <dd className="flex items-center gap-1.5"><FilePenLine {...iconProps} />{project ? "Draft" : "Unsaved"}</dd>
        </div>
      </dl>
    </header>
  );
}
