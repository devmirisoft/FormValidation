"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { FilePen, History, Save, Upload } from "lucide-react";
import { minimalSetup } from "codemirror";
import { html } from "@codemirror/lang-html";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorSelection, EditorState } from "@codemirror/state";
import { EditorView, dropCursor, lineNumbers } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { Button, buttonClass } from "@/src/components/ui/Button";
import { Dialog } from "@/src/components/ui/Dialog";
import { FieldRow } from "@/src/components/ui/FieldRow";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { caption, focusRing, iconProps, input, sectionHeading } from "@/src/components/ui/styles";
import { useAction } from "@/src/modules/customers/components/ActionButtons";
import { createUniversalDraft, publishUniversal, saveUniversalDraft, universalPreviewValues } from "../actions";
import { MERGE_FIELDS, renderAgreementHtml, type MergeValues } from "../html";
import { UNIVERSAL_FIELDS, UNIVERSAL_FIELD_GROUPS } from "../universal";
import { AgreementDocument } from "./AgreementDocument";
import { SNIPPETS } from "./AgreementForm";

/** Starts a new draft (copied from `fromId`, else the starter text) and opens the editor. */
export function CreateDraftButton({ fromId, label }: { fromId: string | null; label: string }) {
  const a = useAction();
  return (
    <div className="flex flex-col items-end gap-2">
      <Button variant="primary" icon={<FilePen {...iconProps} />} pending={a.pending} onClick={() => a.run(() => createUniversalDraft(fromId))}>
        {label}
      </Button>
      {a.errorText && <InlineMessage tone="danger" size="xs">{a.errorText}</InlineMessage>}
    </div>
  );
}

const PREVIEW_DELAY_MS = 300;
/** Drag payload of a field chip; text/plain carries the token too, for drops outside the editor. */
const FIELD_MIME = "application/x-agreement-field";
const token = (key: string) => `{{${key}}}`;

// Syntax colours from slate tokens only (brand is for actions, ui_design.md §1): markup recedes, the agreement text stands out.
const highlight = HighlightStyle.define([
  { tag: [tags.tagName, tags.angleBracket], class: "text-slate-500" },
  { tag: tags.attributeName, class: "text-slate-600" },
  { tag: tags.attributeValue, class: "text-slate-700" },
  { tag: tags.comment, class: "text-slate-500 italic" },
]);
const theme = EditorView.theme({
  "&": { height: "100%", fontSize: "13px", backgroundColor: "white" },
  "&.cm-focused": { outline: "none" },
  // Line height and padding stay CodeMirror's own, so line numbers stay level with their lines.
  ".cm-scroller": { fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" },
  ".cm-content": { color: "var(--color-slate-900)" },
  ".cm-gutters": { backgroundColor: "var(--color-slate-50)", color: "var(--color-slate-500)", borderRight: "1px solid var(--color-slate-200)" },
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection": { backgroundColor: "var(--color-slate-200) !important" },
  ".cm-dropCursor": { borderLeft: "2px solid var(--color-slate-900)" },
});

type Props = {
  version: { id: string; version: number; title: string; bodyHtml: string };
  customers: { id: string; name: string; customerCode: string }[];
  /** Agreements waiting for signatures now: publishing voids and re-sends them. */
  awaitingCount: number;
};

export function UniversalEditor({ version, customers, awaitingCount }: Props) {
  const router = useRouter();
  const [title, setTitle] = useState(version.title);
  const [source, setSource] = useState(version.bodyHtml);
  const [previewSource, setPreviewSource] = useState(version.bodyHtml);
  const [previewAs, setPreviewAs] = useState("");
  const [values, setValues] = useState<MergeValues | null>(null);
  const [confirm, setConfirm] = useState(false);
  const save = useAction();
  const publish = useAction();
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const initial = useRef(version.bodyHtml);

  // CodeMirror owns the text; React mirrors it for preview and saving.
  useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: initial.current,
        extensions: [
          minimalSetup,
          lineNumbers(),
          dropCursor(),
          html({ autoCloseTags: false }),
          syntaxHighlighting(highlight),
          theme,
          EditorView.contentAttributes.of({ "aria-label": "Agreement HTML source", "aria-describedby": "ua-source-hint" }),
          EditorView.updateListener.of((u) => u.docChanged && setSource(u.state.doc.toString())),
          EditorView.domEventHandlers({
            // A field chip dropped anywhere in the text: insert its token exactly at the drop point.
            drop(event, ev) {
              const t = event.dataTransfer?.getData(FIELD_MIME);
              const pos = t ? ev.posAtCoords({ x: event.clientX, y: event.clientY }) : null;
              if (!t || pos === null) return false;
              event.preventDefault();
              ev.dispatch({ changes: { from: pos, insert: t }, selection: { anchor: pos + t.length } });
              ev.focus();
              return true;
            },
          }),
        ],
      }),
    });
    view.current = v;
    return () => v.destroy();
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => setPreviewSource(source), PREVIEW_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [source]);
  const preview = useMemo(
    () => renderAgreementHtml(previewSource, values, values ? "preview" : "placeholders", UNIVERSAL_FIELDS),
    [previewSource, values],
  );

  const payload = { versionId: version.id, title, source };
  const snapshot = JSON.stringify(payload);
  const [saved, setSaved] = useState(snapshot);
  const dirty = snapshot !== saved;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  /** Inserts at the cursor (wrapping any selection), then returns focus to the editor. */
  const insert = (before: string, after = "", placeholder = "") => {
    const v = view.current;
    if (!v) return;
    v.dispatch(
      v.state.changeByRange((r) => {
        const selected = v.state.sliceDoc(r.from, r.to) || placeholder;
        return {
          changes: { from: r.from, to: r.to, insert: before + selected + after },
          range: EditorSelection.range(r.from + before.length, r.from + before.length + selected.length),
        };
      }),
      { scrollIntoView: true },
    );
    v.focus();
  };
  const onChipDrag = (e: DragEvent<HTMLButtonElement>, key: string) => {
    e.dataTransfer.setData(FIELD_MIME, token(key));
    e.dataTransfer.setData("text/plain", token(key));
    e.dataTransfer.effectAllowed = "copy";
  };

  const pickPreview = async (customerId: string) => {
    setPreviewAs(customerId);
    setValues(customerId ? await universalPreviewValues(customerId) : null);
  };

  const pending = save.pending || publish.pending;
  const blocked = preview.unknown.length > 0;
  const error = save.errorText ?? (confirm ? null : publish.errorText);

  return (
    <div>
      <FieldRow id="ua-title" label="Title" required>
        <input id="ua-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className={`${input} max-w-xl`} />
      </FieldRow>

      <div className="mt-6 grid gap-6 xl:grid-cols-[13rem_minmax(0,1fr)_minmax(0,1fr)]">
        {/* 1. Fields */}
        <section aria-labelledby="ua-fields-heading" className="min-w-0">
          <h2 id="ua-fields-heading" className={sectionHeading}>Fields</h2>
          <p className={`${caption} mt-1`}>Drag a field into the text, or click it to insert at the cursor.</p>
          <div className="mt-3 space-y-4 xl:max-h-[600px] xl:overflow-auto xl:pr-1">
            {UNIVERSAL_FIELD_GROUPS.map((g) => (
              <div key={g.title} role="group" aria-labelledby={`ua-group-${g.title}`}>
                <h3 id={`ua-group-${g.title}`} className="text-xs font-medium text-slate-500">{g.title}</h3>
                <ul className="mt-1.5 flex flex-wrap gap-1.5">
                  {g.fields.map((f) => (
                    <li key={f.key}>
                      <button
                        type="button"
                        draggable
                        onDragStart={(e) => onChipDrag(e, f.key)}
                        onClick={() => insert(token(f.key))}
                        title={token(f.key)}
                        aria-label={`Insert ${f.label}`}
                        className={`inline-flex h-7 cursor-grab items-center rounded-control border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 transition-colors duration-150 ease-out hover:border-slate-300 hover:bg-slate-50 active:cursor-grabbing ${focusRing}`}
                      >
                        {f.label}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        {/* 2. Source */}
        <section aria-labelledby="ua-source-heading" className="min-w-0">
          <h2 id="ua-source-heading" className={`${sectionHeading} mb-3`}>Source</h2>
          <div role="toolbar" aria-label="Insert HTML" className="flex flex-wrap items-center gap-1 rounded-t-control border border-b-0 border-slate-300 bg-slate-50 p-1">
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
          </div>
          <div
            ref={host}
            className="h-[560px] overflow-hidden rounded-b-control border border-slate-300 focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-600/20"
          />
          <p id="ua-source-hint" className={`${caption} mt-1.5`}>
            HTML. Fields are written as {"{{field}}"} and filled in for each customer when their agreement is sent.
          </p>
        </section>

        {/* 3. Preview */}
        <section aria-labelledby="ua-preview-heading" className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 id="ua-preview-heading" className={sectionHeading}>Preview</h2>
            <label htmlFor="ua-preview-as" className="sr-only">Preview as</label>
            <select id="ua-preview-as" value={previewAs} onChange={(e) => pickPreview(e.target.value)} className={`${input} w-auto max-w-full`}>
              <option value="">Preview as: field names</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({c.customerCode})</option>
              ))}
            </select>
          </div>
          <div className="space-y-2" aria-live="polite">
            {preview.removed.length > 0 && <InlineMessage tone="warning">Removed when saved: {preview.removed.join(", ")}</InlineMessage>}
            {blocked && (
              <InlineMessage tone="danger">
                Unknown {preview.unknown.length === 1 ? "field" : "fields"} {preview.unknown.map(token).join(", ")}. Remove {preview.unknown.length === 1 ? "it" : "them"} before publishing.
              </InlineMessage>
            )}
            {values && preview.empty.length > 0 && (
              <InlineMessage tone="warning">
                This customer has no value for {preview.empty.map((k) => UNIVERSAL_FIELDS.get(k) ?? MERGE_FIELDS.find((f) => f.key === k)?.label ?? k).join(", ")}.
              </InlineMessage>
            )}
          </div>
          <div className="mt-2 rounded-card bg-slate-100 p-4 sm:p-6 xl:max-h-[600px] xl:overflow-auto">
            <AgreementDocument html={preview.html} signatures={[]} />
          </div>
        </section>
      </div>

      {/* Footer */}
      <div className="-mx-4 mt-6 border-t border-slate-200 bg-white sm:-mx-6 lg:sticky lg:bottom-0 lg:z-20">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="min-w-0 text-sm text-slate-500" aria-live="polite">
            {error ? <InlineMessage tone="danger">{error}</InlineMessage> : dirty ? "Unsaved changes" : "All changes saved"}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/customers/agreement/history" className={buttonClass("ghost")}>
              <History {...iconProps} />
              Version history
            </Link>
            <Button icon={<Save {...iconProps} />} pending={save.pending} disabled={publish.pending} onClick={() => save.run(() => saveUniversalDraft(payload), () => setSaved(snapshot))}>
              Save draft
            </Button>
            <Button variant="primary" icon={<Upload {...iconProps} />} disabled={pending || blocked} onClick={() => setConfirm(true)}>
              Publish
            </Button>
          </div>
        </div>
      </div>

      <Dialog
        open={confirm}
        onClose={() => {
          setConfirm(false);
          publish.setError(null);
        }}
        title={`Publish version ${version.version}?`}
        description={
          awaitingCount > 0
            ? "Signed agreements and drafts will not change. It becomes the default for new customers."
            : "Existing customer agreements will not change. It becomes the default for new customers."
        }
        actions={
          <>
            <Button onClick={() => setConfirm(false)}>Cancel</Button>
            <Button
              variant="primary"
              pending={publish.pending}
              icon={<Upload {...iconProps} />}
              onClick={() =>
                publish.run(() => publishUniversal(payload), () => {
                  setSaved(snapshot);
                  setConfirm(false);
                  router.push(`/customers/agreement/${version.id}`);
                })
              }
            >
              Publish
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm text-slate-700">
          {awaitingCount > 0 && (
            <p>
              <span className="font-medium tabular-nums">{awaitingCount}</span> {awaitingCount === 1 ? "agreement is" : "agreements are"} still waiting for
              signatures. {awaitingCount === 1 ? "It is" : "They are"} replaced and re-sent with this version, signed by you for Omsons. Signed agreements stay
              exactly as signed.
            </p>
          )}
          {publish.error && <InlineMessage tone="danger">{publish.errorText}</InlineMessage>}
        </div>
      </Dialog>
      {save.toastEl}
      {publish.toastEl}
    </div>
  );
}
