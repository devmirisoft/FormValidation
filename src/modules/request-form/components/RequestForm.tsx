"use client";

import { useRouter } from "next/navigation";
import { startTransition, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { CircleCheck, Download, LoaderCircle, Printer, Save, Send } from "lucide-react";
import { Button } from "@/src/components/ui/Button";
import { Dialog } from "@/src/components/ui/Dialog";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { iconProps, sectionHeading, textLink } from "@/src/components/ui/styles";
import { CustomerForm } from "@/src/modules/customers/components/CustomerForm";
import type { NewCustomerForm } from "@/src/modules/customers/queries";
import { formatDate, formatDateTime } from "@/src/modules/dashboard/admin/types";
import { addCustomOption, saveDraft, submitRequest, uploadRequestFile } from "../actions";
import { FILTRATION_PARAMS, SECTIONS, sectionAnchor, type SectionKey } from "../options";
import type { CustomerOption } from "../queries";
import { fieldId, issuesToErrors, sectionOf, submitSchema, type RequestDraft } from "../schema";
import { Section } from "./SectionNav";
import { RequestFormHeader } from "./RequestFormHeader";
import { CustomerDetails } from "./sections/CustomerDetails";
import { DrugDisposition } from "./sections/DrugDisposition";
import type { Errors, ObjectSection } from "./sections/fields";
import { FilterDetails } from "./sections/FilterDetails";
import { FiltrationParameters } from "./sections/FiltrationParameters";
import { Signatories } from "./sections/Signatories";
import { TestProductDetails, type Upload } from "./sections/TestProductDetails";
import { StudiesSelection } from "./sections/StudiesSelection";

const AUTOSAVE_MS = 30_000;
const subscribeToHydration = () => () => {};

/** Draft / revision editor. Saves with draft rules (anything goes), submits with the full rules. */
export function RequestForm({
  project,
  initial,
  revisionNotice,
  customers,
  customerId: initialCustomerId,
  canChangeCustomer,
  newCustomer = null,
  membraneOptions,
  signatureUrls = {},
}: {
  project?: { id: string; number: string; createdAt: string; revisionId: string; revisionNo: number; savedAt: string };
  initial: RequestDraft;
  revisionNotice?: ReactNode;
  customers: CustomerOption[];
  customerId: string;
  canChangeCustomer: boolean;
  /** For the "New customer" pop-up; null hides the option. */
  newCustomer?: NewCustomerForm | null;
  membraneOptions: string[];
  /** Image URLs of signatures already on the draft, by file id. */
  signatureUrls?: Record<string, string>;
}) {
  const router = useRouter();
  // Stream the document immediately, then enable controls when React can retain their edits.
  const ready = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  const [v, setV] = useState(initial);
  const [customerId, setCustomerId] = useState(initialCustomerId);
  // Every edit bumps `version`; a save records the version it sent, so typing during a save stays "unsaved".
  const [version, setVersion] = useState(0);
  const [savedVersion, setSavedVersion] = useState(0);
  const dirty = version !== savedVersion;
  const [savedAt, setSavedAt] = useState<string | null>(project?.savedAt ?? null);
  const savedAtRef = useRef(savedAt);
  const newId = useRef<string | null>(null);
  const activeOperation = useRef(false);
  const uploadingRef = useRef(0);
  const [uploading, setUploading] = useState(0);
  const [documentPending, setDocumentPending] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [serverErrors, setServerErrors] = useState<Errors>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const [saving, startSaving] = useTransition();
  const [submitting, startSubmitting] = useTransition();
  const now = useNow();
  // New customer pop-up. Escape and the close button keep what was typed for next time; Cancel discards it.
  const [addingCustomer, setAddingCustomer] = useState(false);
  const [customerStarted, setCustomerStarted] = useState(false);

  const customer = customers.find((c) => c.id === customerId) ?? null;
  const check = useMemo(() => {
    const snapshot = customer && { id: customer.id, code: customer.code, name: customer.name, address: customer.address, salesRep: customer.salesRep };
    return submitSchema.safeParse({ ...v, customer: snapshot });
  }, [v, customer]);
  const live: Errors = check.success ? {} : issuesToErrors(check.error.issues);
  const errors: Errors = showErrors ? { ...live, ...serverErrors } : serverErrors;
  const bySection = groupBySection(errors);
  const touch = () => {
    setVersion((x) => x + 1);
    setServerErrors({});
  };
  const patch =
    <K extends ObjectSection>(k: K) =>
    (p: Partial<RequestDraft[K]>) => {
      setV((prev) => ({ ...prev, [k]: { ...prev[k], ...p } }) as RequestDraft);
      touch();
    };

  // Latest values for the autosave timer and the leave guard, which outlive a single render.
  const latest = useRef({ v, customerId, version, dirty, errors });
  useEffect(() => {
    latest.current = { v, customerId, version, dirty, errors };
  });

  const chooseCustomer = (id: string) => {
    setCustomerId(id);
    setV((prev) => ({ ...prev, signatories: prev.signatories.map((s) => s.contactId ? { name: null, designation: null, email: null, contactId: null, signature: null } : s) }));
    touch();
  };
  const discardNewCustomer = () => {
    setAddingCustomer(false);
    setCustomerStarted(false);
  };

  const target = useCallback(() => {
    if (project) return { projectId: project.id, revisionId: project.revisionId, savedAt: savedAtRef.current };
    newId.current ??= crypto.randomUUID();
    return { newId: newId.current };
  }, [project]);

  const save = useCallback(
    async (autosave: boolean) => {
      const snap = latest.current;
      try {
        const res = await saveDraft({ target: target(), customerId: snap.customerId, data: snap.v, autosave });
        if (res.ok) {
          savedAtRef.current = res.savedAt;
          setSavedAt(res.savedAt);
          setSavedVersion(snap.version);
          setSaveError(null);
          if (!project) router.replace(`/fillForm/${res.id}`);
          return true;
        }
        setSaveError(res.error ?? "Check the highlighted fields and try saving again.");
        if (res.fieldErrors) {
          setServerErrors(res.fieldErrors);
          if (!autosave) setFocusTick((t) => t + 1);
        }
      } catch {
        setSaveError("The draft couldn’t be saved. Your changes are still here.");
      }
      return false;
    },
    [project, router, target],
  );

  const runSave = useCallback((autosave: boolean) => {
    if (activeOperation.current || uploadingRef.current) return;
    activeOperation.current = true;
    startSaving(async () => {
      try {
        await save(autosave);
      } finally {
        activeOperation.current = false;
      }
    });
  }, [save]);

  useEffect(() => {
    if (!project) return;
    const timer = setInterval(() => {
      if (latest.current.dirty) runSave(true);
    }, AUTOSAVE_MS);
    return () => clearInterval(timer);
  }, [project, runSave]);

  // Warn before leaving with unsaved changes: reload/close, and in-app links.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]");
      if (!(a instanceof HTMLAnchorElement) || a.target === "_blank" || a.origin !== location.origin) return;
      if (a.pathname === location.pathname && a.hash) return; // section links
      if (!window.confirm("You have unsaved changes. Leave without saving?")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  // After a failed submit, bring the first problem (in page order) into view and focus it.
  useEffect(() => {
    if (!focusTick) return;
    const els = Object.keys(latest.current.errors)
      .map((k) => document.getElementById(fieldId(k)) ?? document.getElementById(`${fieldId(k)}-error`))
      .filter((e): e is HTMLElement => !!e)
      .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    const el = els[0] ?? document.getElementById("error-summary");
    el?.scrollIntoView({ block: "center" });
    el?.focus({ preventScroll: true });
  }, [focusTick]);

  const submit = () => {
    if (activeOperation.current || uploadingRef.current) return;
    setShowErrors(true);
    setBanner(null);
    if (!check.success) return setFocusTick((t) => t + 1);
    activeOperation.current = true;
    startSubmitting(async () => {
      try {
        const res = await submitRequest({ target: target(), customerId, data: v });
        if (res.ok) {
          setSavedVersion(version);
          router.push(res.href);
          return;
        }
        setServerErrors(res.fieldErrors ?? {});
        setBanner(res.error ?? null);
        setFocusTick((t) => t + 1);
      } catch {
        setBanner("The request couldn’t be submitted. Your changes are still here.");
        setFocusTick((t) => t + 1);
      } finally {
        activeOperation.current = false;
      }
    });
  };

  const openDocument = (pdf = false) => {
    if (!project || activeOperation.current || uploadingRef.current) return;
    activeOperation.current = true;
    setDocumentPending(true);
    startSaving(async () => {
      try {
        if (latest.current.dirty && !(await save(false))) return;
        const query = `?rev=${project.revisionNo}`;
        if (!pdf) {
          router.push(`/projects/${project.id}/request/print${query}`);
          return;
        }
        const response = await fetch(`/api/projects/${project.id}/request/pdf${query}`);
        if (!response.ok || !response.headers.get("content-type")?.startsWith("application/pdf")) {
          throw new Error("Download unavailable");
        }
        const url = URL.createObjectURL(await response.blob());
        const link = document.createElement("a");
        link.href = url;
        link.download = `${project.number}-R${project.revisionNo}-draft.pdf`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch {
        setSaveError("The document couldn’t be opened. Try again.");
      } finally {
        activeOperation.current = false;
        setDocumentPending(false);
      }
    });
  };

  const upload: Upload = async (kind, file) => {
    uploadingRef.current += 1;
    setUploading(uploadingRef.current);
    try {
      const fd = new FormData();
      if (project) fd.set("projectId", project.id);
      else fd.set("customerId", customerId);
      fd.set("kind", kind);
      fd.set("file", file);
      return await uploadRequestFile(fd);
    } finally {
      uploadingRef.current -= 1;
      setUploading(uploadingRef.current);
    }
  };

  const problemCount = Object.keys(errors).length;

  return (
    <div className="mx-auto w-full max-w-[1100px] px-4 py-8 sm:px-6">
      <form
        aria-labelledby="request-form-title"
        noValidate
        onSubmit={(event) => { event.preventDefault(); submit(); }}
        className="min-w-0 rounded-card border border-slate-200 bg-white"
      >
        <RequestFormHeader project={project} />
        <div className="min-w-0 px-4 py-6 sm:px-8">
          {revisionNotice && <div className="mb-6">{revisionNotice}</div>}
          {banner && <div role="alert" className="mb-6"><InlineMessage tone="danger">{banner}</InlineMessage></div>}
          {(banner || problemCount > 0) && (
            <div id="error-summary" tabIndex={-1} className="mb-6 rounded-control border border-slate-200 p-4" aria-labelledby="error-summary-title">
              <h2 id="error-summary-title" className={sectionHeading}>
                <InlineMessage tone="danger">
                  {problemCount ? "Check the fields below" : "Review the request and try again"}
                </InlineMessage>
              </h2>
              <ul className="mt-4 space-y-3">
                {SECTIONS.filter((s) => bySection[s.key]).map((s) => (
                  <li key={s.key}>
                    <a href={`#${sectionAnchor(s.key)}`} className={`${textLink} text-sm`}>{s.title}</a>
                    <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-700">
                      {bySection[s.key]!.map(([path, message]) => (
                        <li key={path}>{describe(path, message)}</li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <fieldset aria-label="Request details" className="min-w-0" disabled={!ready || submitting || documentPending || (!project && saving)}>
          <Section id="customer" first>
            <CustomerDetails
              options={customers}
              customerId={customerId}
              canChange={canChangeCustomer}
              error={errors.customer}
              onChange={chooseCustomer}
              onNew={newCustomer ? () => {
                setCustomerStarted(true);
                setAddingCustomer(true);
              } : undefined}
            />
          </Section>
          <Section id="studies">
            <StudiesSelection value={v.studies} onChange={patch("studies")} errors={errors} />
          </Section>
          <Section id="filter">
            <FilterDetails
              value={v.filter}
              onChange={patch("filter")}
              errors={errors}
              studies={v.studies.selected}
              membraneOptions={membraneOptions}
              addMembrane={(value) => addCustomOption({ field: "membraneType", value })}
            />
          </Section>
          <Section id="product">
            <TestProductDetails value={v.product} onChange={patch("product")} errors={errors} upload={upload} />
          </Section>
          <Section id="filtration">
            <FiltrationParameters value={v.filtration} onChange={patch("filtration")} errors={errors} />
          </Section>
          <Section id="disposition">
            <DrugDisposition value={v.disposition} onChange={patch("disposition")} errors={errors} upload={upload} />
          </Section>
          <Section id="signatories">
            <Signatories
              value={v.signatories}
              onChange={(change) => {
                setV((prev) => ({ ...prev, signatories: change(prev.signatories) }));
                touch();
              }}
              errors={errors}
              contacts={customer?.contacts ?? []}
              upload={upload}
              uploading={!!uploading}
              signatureUrls={signatureUrls}
            />
          </Section>
          </fieldset>
        </div>

        <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-3 rounded-b-card border-t border-slate-200 bg-white px-4 py-3 sm:px-8 print:hidden">
          <div className="mr-auto">
            <SaveStatus saving={saving} dirty={dirty} error={saveError} savedAt={savedAt ? new Date(savedAt) : null} now={now} />
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button icon={<Save {...iconProps} />} pending={saving && !documentPending} disabled={!ready || submitting || !!uploading || documentPending} onClick={() => runSave(false)}>
              Save draft
            </Button>
            <Button variant="ghost" icon={<Printer {...iconProps} />} disabled={!ready || !project || saving || submitting || !!uploading} onClick={() => openDocument()}>
              Print draft
            </Button>
            <Button variant="ghost" icon={<Download {...iconProps} />} disabled={!ready || !project || saving || submitting || !!uploading} onClick={() => openDocument(true)}>
              Download PDF
            </Button>
            <Button type="submit" variant="primary" icon={<Send {...iconProps} />} pending={submitting} disabled={!ready || saving || !!uploading}>
              Submit for approval
            </Button>
          </div>
        </div>
      </form>
      {newCustomer && (
        // Outside the request's <form>: forms can't be nested.
        <Dialog
          open={addingCustomer}
          onClose={() => {
            setAddingCustomer(false);
            document.getElementById("customer")?.focus(); // the menu it was opened from is gone
          }}
          title="New customer"
          description={newCustomer.canSetCode ? undefined : "The customer code is assigned when you save."} // admins get this as a hint on the code field
        >
          {customerStarted && (
            <CustomerForm
              {...newCustomer}
              popup={{
                onCancel: discardNewCustomer,
                // One transition: the pop-up closes when the reloaded list has the new customer to show.
                onCreated: (id) => startTransition(() => {
                  router.refresh();
                  chooseCustomer(id);
                  discardNewCustomer();
                }),
              }}
            />
          )}
        </Dialog>
      )}
    </div>
  );
}

function groupBySection(errors: Errors): Partial<Record<SectionKey, [string, string][]>> {
  const out: Partial<Record<SectionKey, [string, string][]>> = {};
  for (const [path, message] of Object.entries(errors)) (out[sectionOf(path)] ??= []).push([path, message]);
  return out;
}

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** Error summary line with its row or parameter, e.g. "Component 2: choose the units." */
function describe(path: string, message: string): string {
  const [section, a, b] = path.split(".");
  if (section === "product" && a === "components" && b) return `Component ${Number(b) + 1}: ${lowerFirst(message)}`;
  if (section === "signatories" && a && /^\d+$/.test(a)) return `Signatory ${Number(a) + 1}: ${lowerFirst(message)}`;
  const param = section === "filtration" ? FILTRATION_PARAMS.find((p) => p.key === a) : undefined;
  if (param) return `${param.label}: ${lowerFirst(message)}`;
  return message;
}

/** Re-renders every 30s so "Saved · 2 min ago" stays true. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function relative(d: Date, now: number): string {
  const s = Math.max(0, (now - d.getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return formatDate(d);
}

function SaveStatus({ saving, dirty, error, savedAt, now }: { saving: boolean; dirty: boolean; error: string | null; savedAt: Date | null; now: number }) {
  if (saving) {
    return (
      <p role="status" className="flex items-center gap-1.5 text-sm text-slate-500">
        <LoaderCircle {...iconProps} className="animate-spin" /> Saving…
      </p>
    );
  }
  if (error) return <InlineMessage tone="danger">{error}</InlineMessage>;
  if (!savedAt) return <p role="status" className="text-sm text-slate-600">Save a draft to print or download it.</p>;
  if (dirty) return <p role="status" className="text-sm text-slate-600">Unsaved changes · saves automatically</p>;
  return (
    <p role="status" className="flex items-center gap-1.5 text-sm text-slate-500" title={formatDateTime(savedAt)} suppressHydrationWarning>
      <CircleCheck {...iconProps} className="text-slate-400" /> Saved · {relative(savedAt, now)}
    </p>
  );
}
