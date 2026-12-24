"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type KeyboardEvent, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  Bold,
  Eye,
  FilePlus,
  GripVertical,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Minus,
  Pilcrow,
  Plus,
  Save,
  Send,
  SeparatorHorizontal,
  Table,
  Underline,
  X,
} from "lucide-react";
import { Button } from "@/src/components/ui/Button";
import { Dialog } from "@/src/components/ui/Dialog";
import { FieldRow, fieldProps } from "@/src/components/ui/FieldRow";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { caption, card, focusRing, iconProps, input, sectionHeading, textLink } from "@/src/components/ui/styles";
import { useAction } from "@/src/modules/customers/components/ActionButtons";
import { createAgreement, saveAgreementDraft, sendAgreement } from "../actions";
import { ALLOWED_TAGS, MERGE_FIELDS, renderAgreementHtml, type MergeValues } from "../html";
import type { CustomerSigner } from "../queries";
import { PARTY_LABELS, type DraftSignatory } from "../schema";
import { AgreementDocument } from "./AgreementDocument";

// ─── New agreement (universal or personalised) ───────────────────────────────

/** `universal`: the published universal agreement, or null when there is none to start from. */
export function NewAgreementForm({ customerId, universal }: { customerId: string; universal: { version: number; title: string } | null }) {
  const [type, setType] = useState<"UNIVERSAL" | "PERSONALISED">(universal ? "UNIVERSAL" : "PERSONALISED");
  const [title, setTitle] = useState("");
  const a = useAction();
  const errors = a.error?.fieldErrors ?? {};
  return (
    <form
      className={`${card} max-w-3xl space-y-5 p-5`}
      onSubmit={(e) => {
        e.preventDefault();
        a.run(() => createAgreement({ type, customerId, title }));
      }}
    >
      <fieldset className="space-y-3">
        <legend className="mb-3 text-sm font-medium text-slate-700">Type</legend>
        {([
          ["UNIVERSAL", "Universal", universal ? `${universal.title} · Version ${universal.version}` : "Not available until a universal agreement is published."],
          ["PERSONALISED", "Personalised", "Write the text for this customer only."],
        ] as const).map(([value, label, hint]) => (
          <label key={value} className="flex items-start gap-2 text-sm text-slate-700">
            <input
              type="radio"
              name="agr-type"
              value={value}
              checked={type === value}
              disabled={value === "UNIVERSAL" && !universal}
              onChange={() => {
                setType(value);
                a.setError(null);
              }}
              className={`mt-0.5 h-4 w-4 shrink-0 accent-brand-600 ${focusRing}`}
            />
            <span>
              <span className="block font-medium text-slate-900">{label}</span>
              <span className={`${caption} block tabular-nums`}>{hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {type === "PERSONALISED" && (
        <FieldRow id="agr-title" label="Title" required error={errors.title}>
          <input {...fieldProps("agr-title", errors.title)} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className={input} />
        </FieldRow>
      )}
      {a.error && !errors.title && <InlineMessage tone="danger">{a.errorText}</InlineMessage>}
      <div className="flex justify-end">
        <Button type="submit" variant="primary" pending={a.pending} icon={<FilePlus {...iconProps} />}>
          Create draft
        </Button>
      </div>
    </form>
  );
}

// ─── Editor (ADMIN, DRAFT only) ──────────────────────────────────────────────

type Row = DraftSignatory & { key: number };
type Snippet = { label: string; icon: ReactNode; before: string; after?: string; placeholder?: string };

/** HTML snippet toolbar, shared with the universal agreement editor. */
export const SNIPPETS: Snippet[] = [
  { label: "Heading 1", icon: <Heading1 {...iconProps} />, before: "<h1>", after: "</h1>\n", placeholder: "Heading" },
  { label: "Heading 2", icon: <Heading2 {...iconProps} />, before: "<h2>", after: "</h2>\n", placeholder: "Heading" },
  { label: "Heading 3", icon: <Heading3 {...iconProps} />, before: "<h3>", after: "</h3>\n", placeholder: "Heading" },
  { label: "Paragraph", icon: <Pilcrow {...iconProps} />, before: "<p>", after: "</p>\n", placeholder: "Text" },
  { label: "Bold", icon: <Bold {...iconProps} />, before: "<strong>", after: "</strong>", placeholder: "bold" },
  { label: "Italic", icon: <Italic {...iconProps} />, before: "<em>", after: "</em>", placeholder: "italic" },
  { label: "Underline", icon: <Underline {...iconProps} />, before: "<u>", after: "</u>", placeholder: "underlined" },
  { label: "Bullet list", icon: <List {...iconProps} />, before: "<ul>\n  <li>", after: "</li>\n  <li></li>\n</ul>\n", placeholder: "Item" },
  { label: "Numbered list", icon: <ListOrdered {...iconProps} />, before: "<ol>\n  <li>", after: "</li>\n  <li></li>\n</ol>\n", placeholder: "Item" },
  {
    label: "Table",
    icon: <Table {...iconProps} />,
    before: "<table>\n  <thead>\n    <tr><th>",
    after: "</th><th>Heading</th><th>Heading</th></tr>\n  </thead>\n  <tbody>\n    <tr><td></td><td></td><td></td></tr>\n    <tr><td></td><td></td><td></td></tr>\n  </tbody>\n</table>\n",
    placeholder: "Heading",
  },
  { label: "Horizontal line", icon: <Minus {...iconProps} />, before: "<hr>\n" },
  { label: "Page break", icon: <SeparatorHorizontal {...iconProps} />, before: '<div class="page-break"></div>\n' },
];

const AUTOSAVE_MS = 30_000;
const PREVIEW_DELAY_MS = 300;
const timeFmt = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" });

export type EditorProps = {
  agreement: { id: string; customerId: string; number: string; version: number; title: string; bodyHtml: string; signatories: DraftSignatory[] };
  values: MergeValues;
  omsons: { id: string; name: string }[];
  customerSigners: CustomerSigner[];
};

export function AgreementForm({ agreement, values, omsons, customerSigners }: EditorProps) {
  const router = useRouter();
  const [title, setTitle] = useState(agreement.title);
  const [source, setSource] = useState(agreement.bodyHtml);
  const [rows, setRows] = useState<Row[]>(() => agreement.signatories.map((signatory, key) => ({ ...signatory, key })));
  const [previewSource, setPreviewSource] = useState(agreement.bodyHtml);
  const [confirmSend, setConfirmSend] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [autoError, setAutoError] = useState<string | null>(null);
  const [autoSaving, startAutoSave] = useTransition();
  const a = useAction();
  const sendAction = useAction();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const tabEscape = useRef(false);
  const dragFrom = useRef<number | null>(null);
  const nextSignatoryKey = useRef(agreement.signatories.length);

  const base = `/customers/${agreement.customerId}/agreements/${agreement.id}`;
  const payload = () => ({
    agreementId: agreement.id,
    title,
    source,
    signatories: rows.map((r): DraftSignatory => ({ party: r.party, name: r.name, designation: r.designation, contactId: r.contactId, userId: r.userId })),
  });
  const snapshot = JSON.stringify(payload());
  const [saved, setSaved] = useState(snapshot);
  const dirty = snapshot !== saved;

  // Preview 300 ms after typing stops.
  useEffect(() => {
    const t = window.setTimeout(() => setPreviewSource(source), PREVIEW_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [source]);
  const preview = useMemo(() => renderAgreementHtml(previewSource, values, "preview"), [previewSource, values]);

  // Autosave every 30 s while there are unsaved changes.
  const latest = useRef({ snapshot, dirty, busy: false });
  useEffect(() => {
    latest.current = { snapshot, dirty, busy: a.pending || sendAction.pending || autoSaving };
  });
  useEffect(() => {
    const t = window.setInterval(() => {
      const { snapshot: snap, dirty: isDirty, busy } = latest.current;
      if (!isDirty || busy) return;
      startAutoSave(async () => {
        const r = await saveAgreementDraft(JSON.parse(snap));
        if (r.ok) {
          setSaved(snap);
          setSavedAt(timeFmt.format(new Date()));
          setAutoError(null);
        } else setAutoError(r.error ?? "Autosave failed. Save the draft to see why.");
      });
    }, AUTOSAVE_MS);
    return () => window.clearInterval(t);
  }, []);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = (then?: () => void) => {
    const snap = snapshot;
    a.run(() => saveAgreementDraft(JSON.parse(snap)), () => {
      setSaved(snap);
      setSavedAt(timeFmt.format(new Date()));
      setAutoError(null);
      then?.();
    });
  };

  // ── Source editing ──
  const insert = (before: string, after = "", placeholder = "") => {
    const ta = textareaRef.current;
    if (!ta) return;
    const { selectionStart: s, selectionEnd: e, value } = ta;
    const selected = value.slice(s, e) || placeholder;
    setSource(value.slice(0, s) + before + selected + after + value.slice(e));
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(s + before.length, s + before.length + selected.length);
    });
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Escape") {
      tabEscape.current = true;
      return;
    }
    // Tab indents (2 spaces) unless Esc was pressed first, so keyboard users can still leave the editor.
    if (e.key === "Tab" && !e.shiftKey && !tabEscape.current) {
      e.preventDefault();
      insert("  ");
    }
    tabEscape.current = false;
  };
  const lineCount = source.split("\n").length;

  // ── Signatories ──
  const update = (i: number, patch: Partial<DraftSignatory>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (from: number, to: number) =>
    setRows((r) => {
      if (to < 0 || to >= r.length || from === to) return r;
      const next = [...r];
      const [x] = next.splice(from, 1);
      next.splice(to, 0, x);
      return next;
    });
  const pickCustomer = (i: number, contactId: string) => {
    const c = customerSigners.find((x) => x.contactId === contactId);
    update(i, c ? { contactId: c.contactId, userId: c.portalStatus === "ACTIVE" ? c.userId : null, name: c.name, designation: c.designation } : { contactId: null, userId: null });
  };
  const pickOmsons = (i: number, userId: string) => {
    const u = omsons.find((x) => x.id === userId);
    update(i, { userId: u?.id ?? null, name: u?.name ?? rows[i].name, contactId: null });
  };
  const addRow = (party: DraftSignatory["party"]) => {
    const key = nextSignatoryKey.current++;
    setRows((r) => [...r, { key, party, name: "", designation: "", contactId: null, userId: null }]);
  };

  const pending = a.pending || sendAction.pending;
  const status = autoSaving ? "Saving…" : dirty ? "Unsaved changes" : savedAt ? `Saved at ${savedAt}` : "All changes saved";

  return (
    <div>
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Left: source */}
        <section aria-labelledby="source-heading" className="min-w-0 space-y-4">
          <h2 id="source-heading" className="sr-only">Source</h2>
          <FieldRow id="ed-title" label="Title" required>
            <input id="ed-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className={input} />
          </FieldRow>

          <div>
            <div role="toolbar" aria-label="Insert HTML" aria-controls="ed-source" className="flex flex-wrap items-center gap-1 rounded-t-control border border-b-0 border-slate-300 bg-slate-50 p-1">
              {SNIPPETS.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  title={s.label}
                  aria-label={s.label}
                  onClick={() => insert(s.before, s.after, s.placeholder)}
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-control text-slate-600 transition-colors duration-150 ease-out hover:bg-slate-200 hover:text-slate-900 ${focusRing}`}
                >
                  {s.icon}
                </button>
              ))}
              <label htmlFor="ed-field" className="sr-only">Insert field</label>
              <select
                id="ed-field"
                value=""
                onChange={(e) => e.target.value && insert(`{{${e.target.value}}}`)}
                className={`${input.replace("h-9 w-full", "h-8 w-auto")} py-0 text-slate-600`}
              >
                <option value="">Insert field</option>
                {MERGE_FIELDS.map((f) => (
                  <option key={f.key} value={f.key}>{f.label}</option>
                ))}
              </select>
              <details className="relative ml-auto">
                <summary className={`flex h-8 cursor-pointer list-none items-center rounded-control px-2 text-sm text-slate-600 hover:bg-slate-200 ${focusRing}`}>
                  Allowed tags
                </summary>
                <div className="absolute right-0 z-10 mt-1 w-72 rounded-card border border-slate-200 bg-white p-4 text-sm text-slate-700 shadow-xs">
                  <p className="font-mono text-xs leading-5">{ALLOWED_TAGS.map((t) => `<${t}>`).join(" ")}</p>
                  <p className={`${caption} mt-2`}>
                    Links: http, https and mailto only. Style: text-align only. <span className="font-mono">div</span> only as a page break. Everything else is
                    removed when you save.
                  </p>
                </div>
              </details>
            </div>
            <div className="flex h-[560px] overflow-hidden rounded-b-control border border-slate-300 bg-white focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-600/20">
              <div
                ref={gutterRef}
                aria-hidden
                className="shrink-0 overflow-hidden border-r border-slate-200 bg-slate-50 px-2 py-3 text-right font-mono text-[13px] leading-5 text-slate-500 tabular-nums select-none"
              >
                {Array.from({ length: lineCount }, (_, i) => (
                  <div key={i}>{i + 1}</div>
                ))}
              </div>
              <textarea
                ref={textareaRef}
                id="ed-source"
                aria-label="Agreement HTML source"
                aria-describedby="ed-source-hint"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                onKeyDown={onKeyDown}
                onScroll={(e) => {
                  if (gutterRef.current) gutterRef.current.scrollTop = e.currentTarget.scrollTop;
                }}
                wrap="off"
                spellCheck={false}
                className="min-w-0 flex-1 resize-none px-3 py-3 font-mono text-[13px] leading-5 text-slate-900 focus:outline-none"
              />
            </div>
            <p id="ed-source-hint" className={`${caption} mt-1.5`}>
              Tab inserts 2 spaces. To move on with the keyboard, press Esc, then Tab.
            </p>
          </div>
        </section>

        {/* Right: live preview */}
        <section aria-labelledby="preview-heading" className="min-w-0">
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <h2 id="preview-heading" className={sectionHeading}>Preview</h2>
            <p className={caption}>Fields filled in for this customer</p>
          </div>
          <div className="space-y-2" aria-live="polite">
            {preview.removed.length > 0 && <InlineMessage tone="warning">Removed: {preview.removed.join(", ")}</InlineMessage>}
            {preview.unknown.length > 0 && (
              <InlineMessage tone="danger">
                Unknown {preview.unknown.length === 1 ? "field" : "fields"} {preview.unknown.map((k) => `{{${k}}}`).join(", ")}. Fix before sending.
              </InlineMessage>
            )}
            {preview.empty.length > 0 && (
              <InlineMessage tone="warning">
                No value yet for {preview.empty.map((k) => MERGE_FIELDS.find((f) => f.key === k)?.label ?? k).join(", ")}. You can still send.
              </InlineMessage>
            )}
          </div>
          <div className="mt-2 rounded-card bg-slate-100 p-4 sm:p-6 lg:max-h-[640px] lg:overflow-auto">
            <AgreementDocument
              html={preview.html}
              signatures={rows.map((r, i) => ({ key: String(r.key), party: r.party, order: i, name: r.name, designation: r.designation }))}
            />
          </div>
        </section>
      </div>

      {/* Below: signatories */}
      <section aria-labelledby="signatories-heading" className="mt-10">
        <h2 id="signatories-heading" className={sectionHeading}>Signatories</h2>
        <p className="mt-1 text-sm text-slate-500">
          Customer signatories sign first, in this order, then Omsons. Drag rows or use the arrows to reorder.
        </p>
        <ul className="mt-4 space-y-3">
          {rows.map((r, i) => {
            const contact = r.party === "CUSTOMER" ? customerSigners.find((c) => c.contactId === r.contactId) : null;
            const noPortal = r.party === "CUSTOMER" && r.contactId && !r.userId;
            return (
              <li
                key={r.key}
                draggable
                onDragStart={() => (dragFrom.current = i)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragFrom.current !== null) move(dragFrom.current, i);
                  dragFrom.current = null;
                }}
                className={`${card} p-4`}
              >
                <div className="flex flex-wrap items-start gap-3">
                  <GripVertical {...iconProps} className="mt-8 hidden shrink-0 cursor-grab text-slate-400 sm:block" />
                  <div className="grid min-w-0 basis-full gap-3 sm:flex-1 sm:basis-0 sm:grid-cols-2 lg:grid-cols-4">
                    <FieldRow id={`sg-${r.key}-party`} label="Party">
                      <select
                        id={`sg-${r.key}-party`}
                        value={r.party}
                        onChange={(e) => update(i, { party: e.target.value as DraftSignatory["party"], contactId: null, userId: null })}
                        className={input}
                      >
                        <option value="CUSTOMER">{PARTY_LABELS.CUSTOMER}</option>
                        <option value="OMSONS">{PARTY_LABELS.OMSONS}</option>
                      </select>
                    </FieldRow>
                    <FieldRow id={`sg-${r.key}-signer`} label="Signer">
                      {r.party === "CUSTOMER" ? (
                        <select id={`sg-${r.key}-signer`} value={r.contactId ?? ""} onChange={(e) => pickCustomer(i, e.target.value)} className={input}>
                          <option value="">Choose a contact…</option>
                          {customerSigners.map((c) => (
                            <option key={c.contactId} value={c.contactId}>
                              {c.name}{c.portalStatus === "ACTIVE" ? "" : " (no portal access)"}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <select id={`sg-${r.key}-signer`} value={r.userId ?? ""} onChange={(e) => pickOmsons(i, e.target.value)} className={input}>
                          <option value="">Choose an admin…</option>
                          {omsons.map((u) => (
                            <option key={u.id} value={u.id}>{u.name}</option>
                          ))}
                        </select>
                      )}
                    </FieldRow>
                    <FieldRow id={`sg-${r.key}-name`} label="Name">
                      <input id={`sg-${r.key}-name`} value={r.name} onChange={(e) => update(i, { name: e.target.value })} maxLength={120} className={input} />
                    </FieldRow>
                    <FieldRow id={`sg-${r.key}-designation`} label="Designation">
                      <input
                        id={`sg-${r.key}-designation`}
                        value={r.designation}
                        onChange={(e) => update(i, { designation: e.target.value })}
                        maxLength={120}
                        className={input}
                      />
                    </FieldRow>
                  </div>
                  <div className="ml-auto flex shrink-0 items-center gap-1 sm:mt-6">
                    <Button variant="ghost" className="px-2" aria-label={`Move ${r.name || "signatory"} up`} disabled={i === 0} onClick={() => move(i, i - 1)}>
                      <ArrowUp {...iconProps} />
                    </Button>
                    <Button
                      variant="ghost"
                      className="px-2"
                      aria-label={`Move ${r.name || "signatory"} down`}
                      disabled={i === rows.length - 1}
                      onClick={() => move(i, i + 1)}
                    >
                      <ArrowDown {...iconProps} />
                    </Button>
                    <Button variant="ghost" className="px-2" aria-label={`Remove ${r.name || "signatory"}`} onClick={() => setRows((x) => x.filter((_, j) => j !== i))}>
                      <X {...iconProps} />
                    </Button>
                  </div>
                </div>
                {noPortal && (
                  <div className="mt-3">
                    <InlineMessage tone="warning" size="xs">
                      {contact?.name ?? "This contact"} can&apos;t sign until they have portal access.{" "}
                      <Link href={`/customers/${agreement.customerId}?tab=contacts`} target="_blank" rel="noopener" className={textLink}>
                        Give portal access
                      </Link>
                      {contact?.portalStatus === "INVITED" ? " (invite sent, not yet accepted)" : ""}
                    </InlineMessage>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button icon={<Plus {...iconProps} />} onClick={() => addRow("CUSTOMER")}>Add customer signatory</Button>
          <Button icon={<Plus {...iconProps} />} onClick={() => addRow("OMSONS")}>Add Omsons signatory</Button>
        </div>
      </section>

      {/* Sticky footer */}
      <div className="-mx-4 mt-6 border-t border-slate-200 bg-white sm:-mx-6 lg:sticky lg:bottom-0 lg:z-20 print:hidden">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="min-w-0 text-sm text-slate-500" aria-live="polite">
            {autoError || a.errorText ? <InlineMessage tone="danger">{autoError ?? a.errorText}</InlineMessage> : status}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" icon={<Eye {...iconProps} />} disabled={pending} onClick={() => (dirty ? save(() => router.push(`${base}/print`)) : router.push(`${base}/print`))}>
              Preview full page
            </Button>
            <Button icon={<Save {...iconProps} />} pending={a.pending} onClick={() => save()}>
              Save draft
            </Button>
            <Button variant="primary" icon={<Send {...iconProps} />} disabled={pending} onClick={() => setConfirmSend(true)}>
              Send for signature
            </Button>
          </div>
        </div>
      </div>

      <Dialog
        open={confirmSend}
        onClose={() => {
          setConfirmSend(false);
          sendAction.setError(null);
        }}
        title="Send for signature?"
        description="The text is locked once it's sent. To change it later you'll need to create and send a new version."
        actions={
          <>
            <Button onClick={() => setConfirmSend(false)}>Cancel</Button>
            <Button
              variant="primary"
              pending={sendAction.pending}
              icon={<Send {...iconProps} />}
              onClick={() => {
                const snap = snapshot;
                sendAction.run(() => sendAgreement(JSON.parse(snap)), () => {
                  setSaved(snap);
                  setConfirmSend(false);
                  router.push(base);
                });
              }}
            >
              Send for signature
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm text-slate-700">
          <p>Fields are filled in from the customer master now and won&apos;t change afterwards. Signers are notified in the app:</p>
          <ol className="list-decimal space-y-1 pl-5">
            {[...rows]
              .sort((x, y) => (x.party === y.party ? 0 : x.party === "CUSTOMER" ? -1 : 1))
              .map((r) => (
                <li key={r.key}>
                  {r.name || "Unnamed signatory"} <span className="text-slate-500">· {PARTY_LABELS[r.party]}</span>
                </li>
              ))}
          </ol>
          {sendAction.error && <InlineMessage tone="danger">{sendAction.errorText}</InlineMessage>}
        </div>
      </Dialog>
      {a.toastEl}
    </div>
  );
}
