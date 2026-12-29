import type { ReactNode } from "react";
import { CircleCheck, Clock, FileText } from "lucide-react";
import { card, iconProps, tableHeadCell, textLink } from "@/src/components/ui/styles";
import { formatDate } from "@/src/modules/dashboard/admin/types";
import {
  CYCLE_LABELS,
  FILTER_TYPE_LABELS,
  FILTRATION_PARAMS,
  GAS_LABELS,
  INTEGRITY_TEST_LABELS,
  PORE_SIZES,
  STERILIZATION_LABELS,
  STUDIES,
  STUDY_LABELS,
  formatBytes,
  formatMinutes,
  formatTime24,
} from "../options";
import type { CustomerSnapshot, FileRef, RequestDraft } from "../schema";
import { Section } from "./SectionNav";
import { SignatureImage } from "./SignatureImage";
import { CustomerFacts } from "./sections/CustomerDetails";

export type SignatoryRecord = { id: string; name: string; designation: string; email: string; otpVerifiedAt: Date | null };

/** "Signed · 28 Nov 2026, 14:32 · OTP verified (email)" */
export const signedText = (s: { otpVerifiedAt: Date; email: string }) =>
  `Signed · ${formatDate(s.otpVerifiedAt)}, ${formatTime24(s.otpVerifiedAt)} · OTP verified (${s.email})`;

const join = (xs: string[]) => (xs.length ? xs.join(", ") : null);

export function sterilizationText(f: RequestDraft["filter"]): string | null {
  if (!f.sterilization) return null;
  const parts: string[] = [STERILIZATION_LABELS[f.sterilization]];
  if (f.sterilization === "AUTOCLAVE") {
    if (f.autoclaveTempC != null) parts.push(`${f.autoclaveTempC} °C`);
    if (f.autoclaveTimeMin != null) parts.push(`${f.autoclaveTimeMin} minutes`);
  }
  if (f.sterilization === "GAMMA" && f.gammaDoseKGy != null) parts.push(`${f.gammaDoseKGy} kGy`);
  return parts.join(" · ");
}

export function cyclesText(f: RequestDraft["filter"]): string | null {
  return join(f.cycles.map((c) => (c === "OTHER" ? `Other (${f.otherCycles ?? "—"})` : CYCLE_LABELS[c])));
}

/** Ticked studies in File B order (not the order they were clicked). */
export function studiesList(s: RequestDraft["studies"]): string[] {
  return STUDIES.filter((x) => s.selected.includes(x)).map((x) =>
    x === "INTEGRITY" && s.integrityTests.length
      ? `${STUDY_LABELS[x]} (${s.integrityTests.map((t) => INTEGRITY_TEST_LABELS[t]).join(", ")})`
      : STUDY_LABELS[x],
  );
}

export const paramValue = (key: (typeof FILTRATION_PARAMS)[number]["key"], n: number | null, unit: string) =>
  n == null ? "—" : key === "time" ? formatMinutes(n) : `${n} ${unit}`;

/** Read-only revision, same section layout as the form (ui_design.md: values as text). Server component. */
export function RequestView({
  data,
  customer,
  signatories,
  fileHref,
  signatureSrc,
  signatoryAction,
}: {
  data: RequestDraft;
  customer: CustomerSnapshot;
  /** Signature rows once the revision went out for signature; null before that. */
  signatories: SignatoryRecord[] | null;
  /** Link for an attachment, or null where files can't be opened (public signing page). */
  fileHref?: (id: string) => string | null;
  /** Image URL for an uploaded signature. */
  signatureSrc: (id: string) => string | undefined;
  signatoryAction?: (s: SignatoryRecord) => ReactNode;
}) {
  const { studies, filter: f, product: p, filtration: t, disposition: d } = data;
  const file = (ref: FileRef | null) => (ref ? <FileLink file={ref} href={fileHref?.(ref.id) ?? null} /> : null);

  return (
    <div className="min-w-0 max-w-3xl">
      <Section id="customer" first>
        <CustomerFacts customer={customer} />
      </Section>

      <Section id="studies">
        <Facts
          items={[
            ["Studies", studiesList(studies).length ? <ul className="space-y-1">{studiesList(studies).map((s) => <li key={s}>{s}</li>)}</ul> : null],
            ["Remarks", studies.remarks && <span className="whitespace-pre-wrap">{studies.remarks}</span>],
          ]}
        />
      </Section>

      <Section id="filter">
        <Facts
          items={[
            ["Type of membrane", f.membraneType],
            ["Pore size", join(PORE_SIZES.filter((x) => f.poreSizes.includes(x)))],
            ["Type of filter", f.filterType && FILTER_TYPE_LABELS[f.filterType]],
            ["Size of filter", join(f.sizes)],
            ["Cat. No.", f.catNo],
            ["Sterilization condition", sterilizationText(f)],
            // Autoclave only; older revisions may hold cycles for other methods, so those still show.
            ...(f.sterilization === "AUTOCLAVE" || f.cycles.length ? ([["No. of sterilization cycles", cyclesText(f)]] as const) : []),
          ]}
        />
      </Section>

      <Section id="product">
        <Facts items={[["Name of the test product", p.name]]} />
        <SimpleTable
          caption="Components"
          head={["Sr. No.", "Name of component", "Value", "Units"]}
          numeric={[0, 2]}
          rows={p.components.map((c, i) => [String(i + 1), c.name ?? "—", c.value == null ? "—" : String(c.value), c.unit ?? "—"])}
          empty="No components yet."
        />
        <Facts
          items={[
            ["pH of test product", p.ph == null ? null : <span className="tabular-nums">{p.ph}</span>],
            ["Storage temperature", p.storageTempC == null ? null : <span className="tabular-nums">{p.storageTempC} °C</span>],
            ["Specific information", p.specificInfo && <span className="whitespace-pre-wrap">{p.specificInfo}</span>],
            ["Test product", p.unprepared ? "Unprepared" : "Prepared"],
            ...(p.unprepared
              ? ([["Manufacturing procedure", <TextAndFile key="m" text={p.manufacturingText} file={file(p.manufacturingFile)} />]] as const)
              : []),
          ]}
        />
      </Section>

      <Section id="filtration">
        <SimpleTable
          caption="Parameters for filtration"
          head={["Parameter", "Minimum", "Maximum"]}
          numeric={[1, 2]}
          rows={FILTRATION_PARAMS.map((x) => [x.label, paramValue(x.key, t[x.key].min, x.unit), paramValue(x.key, t[x.key].max, x.unit)])}
        />
        <Facts items={[["Gas type", t.gasType && GAS_LABELS[t.gasType]]]} />
      </Section>

      <Section id="disposition">
        <TextAndFile text={d.text} file={file(d.file)} />
      </Section>

      <Section id="signatories">
        <div className={`${card} overflow-x-auto`}>
          <table className="w-full min-w-[560px] text-sm">
            <caption className="sr-only">Signatories</caption>
            <thead className="border-b border-slate-200 bg-slate-50 text-left">
              <tr>
                {["Name", "Designation", "Signature"].map((h) => (
                  <th key={h} scope="col" className={tableHeadCell}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(signatories ?? data.signatories.map((s, i) => ({ id: String(i), name: s.name ?? "—", designation: s.designation ?? "—", email: s.email ?? "", otpVerifiedAt: null }))).map((s, i) => {
                const image = data.signatories[i]?.signature; // same order as the Signatory rows made from it
                const src = image && signatureSrc(image.id);
                return (
                <tr key={s.id} className="align-top">
                  <th scope="row" className="px-4 py-3 text-left font-normal text-slate-900">
                    {s.name}
                    <span className="block text-xs text-slate-500">{s.email}</span>
                  </th>
                  <td className="px-4 py-3 text-slate-700">{s.designation}</td>
                  <td className="px-4 py-3 text-slate-700">
                    {src && <div className="mb-2"><SignatureImage src={src} name={s.name} /></div>}
                    {!signatories ? (
                      <span className="text-slate-500">Signs by email after submission</span>
                    ) : s.otpVerifiedAt ? (
                      <span className="inline-flex items-start gap-1.5 tabular-nums">
                        <CircleCheck {...iconProps} className="mt-0.5 shrink-0 text-success" />
                        {signedText({ otpVerifiedAt: s.otpVerifiedAt, email: s.email })}
                      </span>
                    ) : (
                      <span className="flex flex-col items-start gap-1">
                        <span className="inline-flex items-center gap-1.5">
                          <Clock {...iconProps} className="shrink-0 text-warning" />
                          Awaiting signature
                        </span>
                        {signatoryAction?.(s)}
                      </span>
                    )}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}

function Facts({ items }: { items: readonly (readonly [string, ReactNode])[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
      {items.map(([label, value]) => (
        <div key={label} className={typeof value === "string" && value.length < 40 ? "" : "sm:col-span-2"}>
          <dt className="text-sm text-slate-500">{label}</dt>
          <dd className="mt-0.5 text-sm break-words text-slate-900">{value || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

function TextAndFile({ text, file }: { text: string | null; file: ReactNode }) {
  if (!text && !file) return <p className="text-sm text-slate-900">—</p>;
  return (
    <div className="space-y-3 text-sm text-slate-900">
      {text && <p className="whitespace-pre-wrap">{text}</p>}
      {file}
    </div>
  );
}

function FileLink({ file, href }: { file: FileRef; href: string | null }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm">
      <FileText {...iconProps} className="text-slate-400" />
      {href ? (
        <a href={href} target="_blank" rel="noreferrer" className={textLink}>{file.name}</a>
      ) : (
        <span className="text-slate-900">{file.name}</span>
      )}
      <span className="text-xs tabular-nums text-slate-500">{formatBytes(file.size)}</span>
    </span>
  );
}

function SimpleTable({ caption, head, rows, numeric = [], empty }: { caption: string; head: string[]; rows: string[][]; numeric?: number[]; empty?: string }) {
  if (rows.length === 0 && empty) return <p className="text-sm text-slate-500">{empty}</p>;
  return (
    <div className={`${card} overflow-x-auto`}>
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-slate-200 bg-slate-50">
          <tr>
            {head.map((h, i) => (
              <th key={h} scope="col" className={`${tableHeadCell} ${numeric.includes(i) ? "text-right" : "text-left"}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r, i) => (
            <tr key={i} className="h-11">
              {r.map((cell, j) => (
                <td key={j} className={`px-4 text-slate-700 ${numeric.includes(j) ? "text-right tabular-nums" : ""}`}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
