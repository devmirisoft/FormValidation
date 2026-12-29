import Image from "next/image";
import { Suspense } from "react";
import { connection } from "next/server";
import { CircleCheck, LinkIcon } from "lucide-react";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { card, iconProps, pageSubtitle, pageTitle, sectionHeading } from "@/src/components/ui/styles";
import { Loading } from "@/src/modules/customers/components/Loading";
import { RequestView, signedText } from "@/src/modules/request-form/components/RequestView";
import { revisionLabel } from "@/src/modules/request-form/options";
import { readDraft } from "@/src/modules/request-form/schema";
import { checkSignToken, embedSignatures } from "@/src/modules/request-form/signing";
import { SignForm } from "./SignForm";

export const metadata = { title: "Sign request · Omsons Filter Validation", robots: { index: false }, referrer: "no-referrer" };

export default function Page(props: PageProps<"/sign/[token]">) {
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="flex h-14 items-center gap-2.5 border-b border-slate-200 bg-white px-4 sm:px-6">
        <Image src="/omsons-logo.png" alt="" width={47} height={28} className="h-7 w-auto shrink-0" />
        <span className="text-sm font-semibold text-slate-900">Omsons Filter Validation</span>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <Suspense fallback={<Loading label="Checking your link…" />}>
          <Sign params={props.params} />
        </Suspense>
      </main>
    </div>
  );
}

const CLOSED = {
  invalid: { title: "This link isn't valid", description: "Open the whole link from your email. If it still doesn't work, ask Omsons to send a new one." },
  expired: { title: "This link has expired", description: "Signing links last 72 hours. Ask your Omsons contact to send you a new one." },
  closed: { title: "Nothing to sign here any more", description: "This request has been revised or cancelled. If it was revised, you'll get a new link." },
} as const;

/** ab•••@example.com */
function mask(email: string): string {
  const [name, domain] = email.split("@");
  return `${name.slice(0, 2)}${"•".repeat(Math.max(1, name.length - 2))}@${domain}`;
}

async function Sign({ params }: { params: PageProps<"/sign/[token]">["params"] }) {
  const { token } = await params;
  await connection();
  const check = await checkSignToken(token);

  if (!check.ok && check.reason !== "signed") {
    return (
      <div className={card}>
        <EmptyState icon={LinkIcon} title={CLOSED[check.reason].title} description={CLOSED[check.reason].description} />
      </div>
    );
  }

  const s = check.ctx.signatory;
  const rev = s.requestRevision;
  const project = rev.requestForm.project;
  const data = readDraft(rev.data);
  const signatures = await embedSignatures(rev.requestForm.id, data);

  return (
    <>
      <div className="mb-8">
        <h1 className={`${pageTitle} tabular-nums`}>Sign request {project.number}</h1>
        <p className={`mt-1 ${pageSubtitle}`}>
          Filter validation request · {revisionLabel(rev.revisionNo)} · {data.customer?.name ?? project.customer.name}
        </p>
      </div>

      <section className={`${card} mb-10 p-5`} aria-labelledby="sign-title">
        <h2 id="sign-title" className={sectionHeading}>
          {s.name}, {s.designation}
        </h2>
        <div className="mt-3">
          {check.ok ? (
            <SignForm token={token} maskedEmail={mask(s.email)} />
          ) : (
            <p className="flex items-start gap-1.5 text-sm text-slate-700 tabular-nums">
              <CircleCheck {...iconProps} className="mt-0.5 shrink-0 text-success" />
              You signed this request. {s.otpVerifiedAt && signedText({ otpVerifiedAt: s.otpVerifiedAt, email: s.email })}
            </p>
          )}
        </div>
      </section>

      <p className="mb-6 text-sm text-slate-500">Read the request below before you sign. Attachments are listed by name.</p>
      {data.customer && <RequestView data={data} customer={data.customer} signatories={rev.signatories} signatureSrc={(id) => signatures.get(id)} />}
    </>
  );
}
