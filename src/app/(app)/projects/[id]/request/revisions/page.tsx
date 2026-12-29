import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageTransition } from "@/src/components/ui/PageTransition";
import { iconProps, pageSubtitle, sectionHeading, textLink } from "@/src/components/ui/styles";
import { Loading } from "@/src/modules/customers/components/Loading";
import { RevisionHistory } from "@/src/modules/request-form/components/RevisionHistory";
import { loadProject } from "@/src/modules/request-form/queries";

export default function Page(props: PageProps<"/projects/[id]/request/revisions">) {
  return (
    <PageTransition fallback={<Loading label="Loading revisions…" />}>
      <Revisions params={props.params} />
    </PageTransition>
  );
}

async function Revisions({ params }: { params: PageProps<"/projects/[id]/request/revisions">["params"] }) {
  const { id } = await params;
  const loaded = await loadProject(id);
  if (!loaded) notFound();
  const { project } = loaded;
  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className={sectionHeading}>Revision history</h2>
          <p className={`mt-1 ${pageSubtitle}`}>Every revision stays exactly as it was submitted. Open one to view or print it.</p>
        </div>
        <Link href={`/projects/${project.id}/request`} className={`${textLink} inline-flex items-center gap-1 text-sm`}>
          <ArrowLeft {...iconProps} /> Back to request
        </Link>
      </div>
      <RevisionHistory project={project} />
    </>
  );
}
