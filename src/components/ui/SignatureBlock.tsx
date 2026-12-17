import type { ReactNode } from "react";
import { CircleCheck, Clock } from "lucide-react";

/**
 * One signature box as it appears on screen and on paper: the image (or an empty box, or the signer's
 * "Sign here" action), then name, designation and when it was signed.
 */
export function SignatureBlock({
  party,
  name,
  designation,
  imageUrl,
  signedLabel,
  action,
}: {
  party: string;
  name: string;
  designation?: string | null;
  /** Short-lived URL of the signature PNG, made after the access check. */
  imageUrl?: string | null;
  /** "Signed 17 Dec 2026, 12:40"; absent while unsigned. */
  signedLabel?: string | null;
  /** Shown inside the empty box, e.g. the signer's "Sign here" button on their turn. */
  action?: ReactNode;
}) {
  return (
    <div className="break-inside-avoid">
      <p className="text-xs text-slate-500">{party}</p>
      <div className="mt-1.5 flex h-24 items-center justify-center rounded-control border border-slate-300 bg-white p-2 print:border-slate-400">
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- signed, expiring URL; nothing for next/image to optimise
          <img src={imageUrl} alt={`Signature of ${name}`} className="max-h-full max-w-full object-contain" />
        ) : (
          action
        )}
      </div>
      <p className="mt-2 text-sm font-medium text-slate-900">{name || "—"}</p>
      {designation && <p className="text-sm text-slate-600">{designation}</p>}
      <p className="mt-0.5 flex items-center gap-1 text-xs tabular-nums text-slate-500">
        {signedLabel ? (
          <>
            <CircleCheck size={12} strokeWidth={1.75} className="text-success print:hidden" aria-hidden /> {signedLabel}
          </>
        ) : (
          <>
            <Clock size={12} strokeWidth={1.75} className="print:hidden" aria-hidden /> Not signed yet
          </>
        )}
      </p>
    </div>
  );
}
