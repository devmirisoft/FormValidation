import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ArrowLeft, Download } from "lucide-react";
import { buttonClass } from "@/src/components/ui/Button";
import { card, iconProps, textLink } from "@/src/components/ui/styles";
import { signedUrl } from "@/src/lib/storage";
import { Loading } from "@/src/modules/customers/components/Loading";
import { PrintButton } from "@/src/modules/request-form/components/RequestActions";
import { RequestPrint } from "@/src/modules/request-form/components/RequestPrint";
import { MEMBRANE_TYPES } from "@/src/modules/request-form/options";
import { loadProject, toSnapshot } from "@/src/modules/request-form/queries";
import { readDraft } from "@/src/modules/request-form/schema";

export default function Page(props: PageProps<"/projects/[id]/request/print">) {
  return (
    <Suspense fallback={<Loading label="Preparing the print view…" />}>
      <Print params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

/** On screen: a preview with Print and Download PDF. In print media (and the PDF): only the document. */
async function Print({ params, searchParams }: Pick<PageProps<"/projects/[id]/request/print">, "params" | "searchParams">) {
  const { id } = await params;
  const loaded = await loadProject(id);
  if (!loaded) notFound();
  const { project } = loaded;
  const asked = (await searchParams).rev;
  const rev =
    typeof asked === "string" ? project.revisions.find((r) => String(r.revisionNo) === asked) : (project.current ?? project.latest);
  if (!rev) notFound();
  const data = readDraft(rev.data);
  const query = `?rev=${rev.revisionNo}`;
  const signatures = rev.signatories.flatMap((s) => s.otpVerifiedAt ? [s.otpVerifiedAt.getTime()] : []);
  const signed = signatures.length && signatures.length === rev.signatories.length ? new Date(Math.max(...signatures)) : null;

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href={rev.submittedAt ? `/projects/${project.id}/request${query}` : `/fillForm/${project.id}`}
          className={`${textLink} inline-flex items-center gap-1 text-sm`}
        >
          <ArrowLeft {...iconProps} /> {rev.submittedAt ? "Back to request" : "Back to editing"}
        </Link>
        <div className="flex gap-2">
          <a href={`/api/projects/${project.id}/request/pdf${query}`} className={buttonClass("secondary")}>
            <Download {...iconProps} /> Download PDF
          </a>
          <PrintButton />
        </div>
      </div>
      <div className="overflow-x-auto print:overflow-visible">
        <div className={`${card} min-w-[640px] print:min-w-0 print:border-0`}>
          <RequestPrint
            number={project.number}
            revisionNo={rev.revisionNo}
            isDraft={!rev.submittedAt}
            dates={{ created: rev.createdAt, submitted: rev.submittedAt, signed }}
            data={data}
            customer={data.customer ?? toSnapshot(project.customer)}
            signatories={rev.signatories.length ? rev.signatories : null}
            signatureSrc={(fileId) => signedUrl(fileId)}
            membraneOptions={[...MEMBRANE_TYPES]}
          />
        </div>
      </div>
    </>
  );
}
