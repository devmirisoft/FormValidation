import type { ReactNode } from "react";
import { SignatureBlock } from "@/src/components/ui/SignatureBlock";
import type { SignatoryParty } from "@/src/generated/prisma/enums";
import { Watermark } from "@/src/modules/accounts/components/TaxDocument";
import { displayHtml } from "../html";
import { PARTY_LABELS } from "../schema";

export type SignatureView = {
  key: string;
  party: SignatoryParty;
  order: number;
  name: string;
  designation: string;
  imageUrl?: string | null;
  signedLabel?: string | null;
  action?: ReactNode;
};

/**
 * The agreement as a page: its text, then the signature blocks in signing order (customer first, then Omsons).
 * The HTML is sanitised here whatever the caller passes, so nothing unsanitised is ever rendered.
 */
export function AgreementDocument({
  html,
  signatures,
  watermark,
  header,
}: {
  html: string;
  signatures: SignatureView[];
  watermark?: string | null;
  header?: ReactNode;
}) {
  const ordered = [...signatures].sort(
    // Same order as lib/signatures.ts currentTurn (not imported: it pulls node:crypto into the client).
    (a, b) => (a.party === b.party ? a.order - b.order : a.party === "CUSTOMER" ? -1 : 1),
  );
  return (
    <article className="relative mx-auto w-full max-w-[210mm] bg-white px-6 py-8 sm:px-[14mm] sm:py-[16mm] print:max-w-none print:p-0">
      {watermark && <Watermark text={watermark} />}
      <div className="relative">
        {header}
        <div className="agreement-doc" dangerouslySetInnerHTML={{ __html: displayHtml(html) }} />
        {ordered.length > 0 && (
          <section aria-label="Signatures" className="mt-10 grid gap-x-8 gap-y-6 sm:grid-cols-2 print:grid-cols-2">
            {ordered.map((s) => (
              <SignatureBlock
                key={s.key}
                party={PARTY_LABELS[s.party]}
                name={s.name}
                designation={s.designation}
                imageUrl={s.imageUrl}
                signedLabel={s.signedLabel}
                action={s.action}
              />
            ))}
          </section>
        )}
      </div>
    </article>
  );
}
