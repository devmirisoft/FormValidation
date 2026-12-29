import Image from "next/image";
import type { ReactNode } from "react";
import { Check } from "lucide-react";
import {
  CYCLE_LABELS,
  CYCLE_OPTIONS,
  FILTER_SIZES,
  FILTER_TYPES,
  FILTER_TYPE_LABELS,
  FILTRATION_PARAMS,
  GAMMA_DOSES,
  GAS_LABELS,
  GAS_TYPES,
  INTEGRITY_TESTS,
  INTEGRITY_TEST_LABELS,
  PORE_SIZES,
  SECTIONS,
  STUDIES,
  STUDY_LABELS,
  formatPrintDate,
  formatTime24,
  isQsUnit,
  revisionLabel,
} from "../options";
import type { CustomerSnapshot, RequestDraft } from "../schema";
import { paramValue, type SignatoryRecord } from "./RequestView";
import { SignatureImage } from "./SignatureImage";

/**
 * The request as a printed A4 document, in File B order with ticked boxes. Also the source of the PDF
 * download (rendered by a headless browser). Drafts carry a DRAFT watermark on every page.
 */
export function RequestPrint({
  number,
  revisionNo,
  isDraft,
  dates,
  data,
  customer,
  signatories,
  signatureSrc,
  membraneOptions,
}: {
  number: string;
  revisionNo: number;
  isDraft: boolean;
  dates: { created: Date; submitted: Date | null; signed: Date | null };
  data: RequestDraft;
  customer: CustomerSnapshot;
  signatories: SignatoryRecord[] | null;
  /** Image URL for an uploaded signature. */
  signatureSrc: (id: string) => string | undefined;
  membraneOptions: string[];
}) {
  const { studies: s, filter: f, product: p, filtration: t, disposition: d } = data;
  // The official printed request keeps the terminology on Omsons' original form.
  const paperTitles = { customer: "Details of the customer", signatories: "Signatories (customer)" };
  const title = (i: number) => {
    const section = SECTIONS[i];
    const label = section.key === "customer" || section.key === "signatories" ? paperTitles[section.key] : section.title;
    return `${i + 1}. ${label}`;
  };
  const membranes = f.membraneType && !membraneOptions.includes(f.membraneType) ? [...membraneOptions, f.membraneType] : membraneOptions;
  const people = signatories ?? data.signatories.map((x, i) => ({ id: String(i), name: x.name ?? "", designation: x.designation ?? "", email: x.email ?? "", otpVerifiedAt: null }));

  return (
    <article data-request-print className="relative mx-auto max-w-[210mm] bg-white p-[14mm] text-[12px] leading-snug text-slate-900 print:max-w-none print:p-0">
      {isDraft && (
        <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden print:fixed">
          <span className="-rotate-[30deg] text-[140px] font-semibold tracking-[0.2em] text-slate-200/70 select-none">DRAFT</span>
        </div>
      )}
      <table role="presentation" className="relative block w-full print:table">
        <thead className="block print:table-header-group"><tr className="block print:table-row"><td className="block pb-5 print:table-cell">
        <header className="flex items-start justify-between gap-6 border-b border-slate-400 pb-3">
          <div className="flex items-center gap-3">
            <Image src="/omsons-logo.png" alt="Omsons" width={48} height={48} className="h-12 w-12 object-contain" loading="eager" />
            <div>
              <p className="text-base font-semibold tracking-wide">OMSONS GLASSWARE PVT. LTD.</p>
              <p className="text-sm">Filter Validation Request Form</p>
            </div>
          </div>
          <dl className="grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5 text-right tabular-nums">
            <dt className="text-slate-600">Request no.</dt>
            <dd className="font-semibold">{number}</dd>
            <dt className="text-slate-600">Revision</dt>
            <dd>{revisionLabel(revisionNo)}{isDraft ? " (draft)" : ""}</dd>
            <dt className="text-slate-600">Created</dt>
            <dd>{formatPrintDate(dates.created)}</dd>
            {dates.submitted && (
              <>
                <dt className="text-slate-600">Submitted</dt>
                <dd>{formatPrintDate(dates.submitted)}</dd>
              </>
            )}
            {dates.signed && (
              <>
                <dt className="text-slate-600">Signed</dt>
                <dd>{formatPrintDate(dates.signed)}</dd>
              </>
            )}
          </dl>
        </header>
        </td></tr></thead>
        <tbody className="block print:table-row-group"><tr className="block print:table-row"><td className="block print:table-cell">
        <div className="space-y-5">
        <Part title={title(0)}>
          <Grid>
            <Row label="Name of the Organization">{customer.name}</Row>
            <Row label="Address of the Organization">{customer.address}</Row>
            <Row label="Customer Code / (Sales Representative)">
              {customer.code}
              {customer.salesRep && ` / (${customer.salesRep.name}${customer.salesRep.level ? `, ${customer.salesRep.level}` : ""})`}
            </Row>
          </Grid>
        </Part>

        <Part title={title(1)} split>
          <p className="mb-2">Tick mark on the studies to be performed under Process Specific Validation:</p>
          <div className="grid grid-cols-2 gap-x-8 gap-y-1.5 border border-slate-400 p-3">
            {STUDIES.map((st, i) => (
              <div key={st} className={i < 3 ? "col-start-1" : "col-start-2"} style={{ gridRow: (i % 3) + 1 }}>
                <Box on={s.selected.includes(st)}>{`${i + 1}. ${STUDY_LABELS[st]}`}</Box>
                {st === "INTEGRITY" && (
                  <div className="mt-1 ml-6 flex flex-wrap gap-x-4 gap-y-1">
                    {INTEGRITY_TESTS.map((it) => (
                      <Box key={it} on={s.integrityTests.includes(it)}>{INTEGRITY_TEST_LABELS[it]}</Box>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
          <Grid className="mt-2">
            <Row label="Remarks"><Multiline text={s.remarks} /></Row>
          </Grid>
        </Part>

        <Part title={title(2)}>
          <Grid>
            <Row label="Type of Membrane">
              <Boxes>{membranes.map((m) => <Box key={m} on={f.membraneType === m}>{m}</Box>)}</Boxes>
            </Row>
            {/* Requests submitted before pore size was added print as they were signed. */}
            {(isDraft || f.poreSizes.length > 0) && (
              <Row label="Pore Size">
                <Boxes>{PORE_SIZES.map((x) => <Box key={x} on={f.poreSizes.includes(x)}>{x}</Box>)}</Boxes>
              </Row>
            )}
            <Row label="Type of Filter">
              <Boxes>{FILTER_TYPES.map((ft) => <Box key={ft} on={f.filterType === ft}>{FILTER_TYPE_LABELS[ft]}</Box>)}</Boxes>
            </Row>
            <Row label="Size of Filter">
              <div className="space-y-1">
                {(["MEMBRANE", "CAPSULE", "CARTRIDGE"] as const).map((ft) => (
                  <div key={ft} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="w-16 text-slate-600">{FILTER_TYPE_LABELS[ft]}</span>
                    {FILTER_SIZES[ft].map((z) => (
                      <Box key={z} on={f.filterType === ft && f.sizes.includes(z)}>{z}</Box>
                    ))}
                  </div>
                ))}
              </div>
            </Row>
            <Row label="Cat. No.">{f.catNo ?? ""}</Row>
            <Row label="Sterilization Condition">
              <div className="space-y-1">
                <div className="flex flex-wrap gap-x-3">
                  <Box on={f.sterilization === "AUTOCLAVE"}>Autoclave</Box>
                  <span>
                    Temperature: <Blank>{f.sterilization === "AUTOCLAVE" ? f.autoclaveTempC : null}</Blank> °C · Time:{" "}
                    <Blank>{f.sterilization === "AUTOCLAVE" ? f.autoclaveTimeMin : null}</Blank> min
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-3">
                  <Box on={f.sterilization === "GAMMA"}>Gamma</Box>
                  <span className="text-slate-600">Dose</span>
                  {GAMMA_DOSES.map((g) => (
                    <Box key={g} on={f.sterilization === "GAMMA" && f.gammaDoseKGy === g}>{`${g} kGy`}</Box>
                  ))}
                </div>
                <Box on={f.sterilization === "EO"}>EO sterilized</Box>
              </div>
            </Row>
            <Row label="No. of Sterilization Cycles">
              <Boxes>
                {CYCLE_OPTIONS.map((c) => (
                  <Box key={c} on={f.cycles.includes(c)}>
                    {c === "OTHER" ? <>Other: <Blank>{f.cycles.includes("OTHER") ? f.otherCycles : null}</Blank></> : CYCLE_LABELS[c]}
                  </Box>
                ))}
              </Boxes>
            </Row>
          </Grid>
        </Part>

        <Part title={title(3)}>
          <Grid>
            <Row label="Name of the Test Product to be Validated">{p.name ?? ""}</Row>
          </Grid>
          <table className="mt-2 w-full border-collapse">
            <thead>
              <tr>
                {["Sr. No.", "Name of Components", "Value", "Units"].map((h) => (
                  <th key={h} scope="col" className="border border-slate-400 bg-slate-50 px-2 py-1 text-left font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {p.components.map((c, i) => (
                <tr key={i} className="break-inside-avoid-page">
                  <td className="w-14 border border-slate-400 px-2 py-1 tabular-nums">{i + 1}</td>
                  <td className="border border-slate-400 px-2 py-1">{c.name}</td>
                  <td className="w-24 border border-slate-400 px-2 py-1 text-right tabular-nums">{isQsUnit(c.unit) ? "—" : c.value}</td>
                  <td className="w-28 border border-slate-400 px-2 py-1">{c.unit}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Grid className="mt-2">
            <Row label="pH of Test Product"><span className="tabular-nums">{p.ph}</span></Row>
            <Row label="Storage Temperature (°C)"><span className="tabular-nums">{p.storageTempC}</span></Row>
            <Row label="Specific Information if any"><Multiline text={p.specificInfo} /></Row>
            <Row label="Manufacturing Procedure (only if the drug/test product is unprepared)">
              <Box on={p.unprepared}>The test product is unprepared</Box>
              {p.unprepared && (
                <div className="mt-1">
                  <Multiline text={p.manufacturingText} />
                  {p.manufacturingFile && <p className="mt-1 text-slate-600">Attached: {p.manufacturingFile.name}</p>}
                </div>
              )}
            </Row>
          </Grid>
        </Part>

        <Part title={title(4)}>
          <table className="w-full border-collapse">
            <thead>
              <tr>
                {["Parameter", "Minimum", "Maximum"].map((h) => (
                  <th key={h} scope="col" className="border border-slate-400 bg-slate-50 px-2 py-1 text-left font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {FILTRATION_PARAMS.map((x) => (
                <tr key={x.key}>
                  <th scope="row" className="border border-slate-400 px-2 py-1 text-left font-normal">{x.label}</th>
                  <td className="border border-slate-400 px-2 py-1 tabular-nums">{paramValue(x.key, t[x.key].min, x.unit)}</td>
                  <td className="border border-slate-400 px-2 py-1 tabular-nums">{paramValue(x.key, t[x.key].max, x.unit)}</td>
                </tr>
              ))}
              <tr>
                <th scope="row" className="border border-slate-400 px-2 py-1 text-left font-normal">Gas Type</th>
                <td colSpan={2} className="border border-slate-400 px-2 py-1">
                  <Boxes>{GAS_TYPES.map((g) => <Box key={g} on={t.gasType === g}>{GAS_LABELS[g]}</Box>)}</Boxes>
                </td>
              </tr>
            </tbody>
          </table>
        </Part>

        <Part title={title(5)} split>
          <div className="min-h-12 border border-slate-400 p-2">
            <Multiline text={d.text} />
            {d.file && <p className="mt-1 text-slate-600">Attached: {d.file.name}</p>}
          </div>
        </Part>

        <Part title={title(6)}>
          <table className="w-full border-collapse">
            <thead>
              <tr>
                {["Name", "Designation", "Signature"].map((h) => (
                  <th key={h} scope="col" className="border border-slate-400 bg-slate-50 px-2 py-1 text-left font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {people.map((x, i) => {
                const image = data.signatories[i]?.signature;
                const src = image && signatureSrc(image.id);
                return (
                <tr key={x.id} className="break-inside-avoid-page align-top">
                  <td className="border border-slate-400 px-2 py-2">{x.name}</td>
                  <td className="border border-slate-400 px-2 py-2">{x.designation}</td>
                  <td className="border border-slate-400 px-2 py-2 tabular-nums">
                    {src && <SignatureImage src={src} name={x.name} />}
                    {x.otpVerifiedAt ? (
                      <>
                        Signed {formatPrintDate(x.otpVerifiedAt)} {formatTime24(x.otpVerifiedAt)}
                        <span className="block text-slate-600"><Check className="mr-1 inline" size={11} aria-hidden />OTP verified ({x.email})</span>
                      </>
                    ) : (
                      <span className="text-slate-600">{signatories ? "Awaiting signature" : "Signature pending"}</span>
                    )}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </Part>
        </div>
        </td></tr></tbody>
      </table>
    </article>
  );
}

function Part({ title, split = false, children }: { title: string; split?: boolean; children: ReactNode }) {
  return (
    <section className={split ? undefined : "break-inside-avoid-page"}>
      <h2 className="mb-1.5 break-after-avoid-page text-[13px] font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Grid({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`divide-y divide-slate-400 border border-slate-400 ${className}`}>{children}</div>;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[38%_1fr] divide-x divide-slate-400">
      <div className="px-2 py-1 text-slate-700">{label}</div>
      <div className="min-w-0 px-2 py-1 wrap-anywhere">{children}</div>
    </div>
  );
}

function Boxes({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-x-3 gap-y-1">{children}</div>;
}

/** Tick box, as on the paper form. */
function Box({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center border border-slate-600" aria-hidden>
        {on && <Check size={11} strokeWidth={2.5} />}
      </span>
      <span>{children}</span>
      <span className="sr-only">{on ? "(ticked)" : "(not ticked)"}</span>
    </span>
  );
}

function Blank({ children }: { children: ReactNode }) {
  return <span className="inline-block min-w-8 border-b border-slate-500 text-center tabular-nums">{children ?? " "}</span>;
}

function Multiline({ text }: { text: string | null }) {
  return text ? <span className="whitespace-pre-wrap wrap-anywhere">{text}</span> : null;
}
