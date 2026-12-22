// Agreement HTML: allowlist sanitiser and merge fields. Pure: the server (save, send, view, print) and the
// editor's live preview run the same functions.
import sanitizeHtml from "sanitize-html";

export const ALLOWED_TAGS = [
  "p", "h1", "h2", "h3", "strong", "em", "u", "s", "ul", "ol", "li",
  "table", "thead", "tbody", "tr", "th", "td", "br", "hr", "blockquote", "span", "a", "div",
] as const;
const ALLOWED = new Set<string>(ALLOWED_TAGS);
const SCHEMES = ["http", "https", "mailto"];
/** Preview-only marker for unknown or empty fields. */
const MISSING_CLASS = "merge-missing";
/** Preview-only marker for a field shown by its label (no customer chosen). */
const FIELD_CLASS = "merge-field";
const CLASSES: Record<string, string[]> = { div: ["page-break"], span: [MISSING_CLASS, FIELD_CLASS] };

/** Keeps a valid text-align declaration; anything else in the style attribute is dropped. */
function cleanStyle(style: string): { kept: string | null; dropped: boolean } {
  let kept: string | null = null;
  let dropped = false;
  for (const decl of style.split(";")) {
    if (!decl.trim()) continue;
    const i = decl.indexOf(":");
    const prop = decl.slice(0, i).trim().toLowerCase();
    const value = decl.slice(i + 1).trim().toLowerCase();
    if (i > 0 && prop === "text-align" && /^(left|right|center|justify)$/.test(value)) kept = `text-align: ${value}`;
    else dropped = true;
  }
  return { kept, dropped };
}

/** The scheme of a link ("javascript"), or null for a relative link. Control characters and spaces are ignored, as browsers do. */
function scheme(href: string): string | null {
  const m = /^([a-z][a-z0-9+.-]*):/i.exec(href.replace(/[\u0000- ]/g, ""));
  return m ? m[1].toLowerCase() : null;
}

/**
 * Allowlist sanitiser (sanitize-html). Returns the clean HTML and what was removed, e.g. ["<script>", "onerror attribute"].
 * Style parsing is done here rather than by sanitize-html's postcss, so this also runs in the browser.
 */
export function sanitizeAgreementHtml(html: string): { html: string; removed: string[] } {
  const removed = new Set<string>();
  const clean = sanitizeHtml(html, {
    allowedTags: [...ALLOWED_TAGS],
    // `class` is deliberately not listed: allowedClasses alone admits only the classes named there.
    allowedAttributes: { "*": ["style"], a: ["href"] },
    allowedClasses: CLASSES,
    allowedSchemes: SCHEMES,
    allowedSchemesAppliedToAttributes: ["href"],
    allowProtocolRelative: false,
    parseStyleAttributes: false,
    disallowedTagsMode: "discard",
    transformTags: {
      // Runs for every tag before the allowlist check: records what goes and pre-filters attribute values.
      "*": (tagName, attribs) => {
        if (!ALLOWED.has(tagName)) {
          removed.add(`<${tagName}>`);
          return { tagName, attribs };
        }
        const next: Record<string, string> = {};
        for (const [name, value] of Object.entries(attribs)) {
          if (name === "style") {
            const s = cleanStyle(value);
            if (s.kept) next.style = s.kept;
            if (s.dropped) removed.add("styles other than text-align");
          } else if (name === "href" && tagName === "a") {
            const s = scheme(value);
            if (s === null ? !value.trim().startsWith("//") : SCHEMES.includes(s)) next.href = value;
            else removed.add(s ? `${s}: link` : "protocol-relative link");
          } else if (name === "class" && CLASSES[tagName]) {
            if (CLASSES[tagName].includes(value.trim())) next.class = value.trim();
            else removed.add(`class "${value}"`);
          } else {
            removed.add(`${name} attribute`);
          }
        }
        return { tagName, attribs: next };
      },
    },
  });
  return { html: clean, removed: [...removed] };
}

// ─── Merge fields ────────────────────────────────────────────────────────────

export const MERGE_FIELDS = [
  { key: "customer.name", label: "Customer name" },
  { key: "customer.code", label: "Customer code" },
  { key: "customer.type", label: "Customer type" },
  { key: "customer.address", label: "Customer address" },
  { key: "customer.addressLine1", label: "Address line 1" },
  { key: "customer.addressLine2", label: "Address line 2" },
  { key: "customer.city", label: "Customer city" },
  { key: "customer.state", label: "Customer state" },
  { key: "customer.country", label: "Customer country" },
  { key: "customer.postalCode", label: "Customer postal code" },
  { key: "customer.gstin", label: "Customer GSTIN" },
  { key: "customer.pan", label: "Customer PAN" },
  { key: "customer.paymentTerms", label: "Payment terms" },
  { key: "customer.creditLimit", label: "Credit limit" },
  { key: "customer.creditDays", label: "Credit days" },
  { key: "customer.contact.name", label: "Customer contact name" },
  { key: "customer.contact.designation", label: "Customer contact designation" },
  { key: "customer.contact.phone", label: "Customer contact phone" },
  { key: "customer.contact.email", label: "Customer contact email" },
  { key: "customer.assignedStaff.name", label: "Assigned staff" },
  { key: "customer.remarks", label: "Remarks" },
  { key: "company.legalName", label: "Omsons legal name" },
  { key: "company.address", label: "Omsons address" },
  { key: "company.gstin", label: "Omsons GSTIN" },
  { key: "agreement.number", label: "Agreement number" },
  { key: "agreement.version", label: "Agreement version" },
  { key: "agreement.date", label: "Agreement date" },
] as const;
export type MergeKey = (typeof MERGE_FIELDS)[number]["key"];
export type MergeValues = Record<MergeKey, string>;

const LABEL = new Map<string, string>(MERGE_FIELDS.map((f) => [f.key, f.label]));
const FIELD_RE = /\{\{\s*([^{}\s]+)\s*\}\}/g;

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const missing = (text: string) => `<span class="${MISSING_CLASS}">${escapeHtml(text)}</span>`;

/**
 * Agreement HTML as shown and printed: fields resolved (values escaped), then sanitised, so no value can
 * smuggle markup or a javascript: link in. "preview" marks unknown and empty fields; "final" leaves empties blank;
 * "placeholders" (no customer chosen) shows each known field as «its label». `known` narrows the allowed fields
 * (labels by key); anything outside it counts as unknown.
 */
export function renderAgreementHtml(
  source: string,
  values: MergeValues | null,
  mode: "preview" | "final" | "placeholders",
  known: ReadonlyMap<string, string> = LABEL,
) {
  const unknown = new Set<string>();
  const empty = new Set<string>();
  const resolved = source.replace(FIELD_RE, (_, key: string) => {
    if (!known.has(key)) {
      unknown.add(key);
      return mode === "final" ? "" : missing(`Unknown field: ${key}`);
    }
    if (mode === "placeholders" || !values) return `<span class="${FIELD_CLASS}">«${escapeHtml(known.get(key)!)}»</span>`;
    const value = values[key as MergeKey];
    if (!value) {
      empty.add(key);
      return mode === "preview" ? missing(`No value: ${LABEL.get(key)}`) : "";
    }
    return escapeHtml(value);
  });
  const { html, removed } = sanitizeAgreementHtml(resolved);
  return { html, removed, unknown: [...unknown], empty: [...empty] };
}

/** Field keys in the source that aren't merge fields (or not in `known`). Sending and publishing are blocked while any remain. */
export function unknownFields(source: string, known: ReadonlyMap<string, string> = LABEL): string[] {
  return [...new Set([...source.matchAll(FIELD_RE)].map((m) => m[1]).filter((k) => !known.has(k)))];
}

/** Every displayed agreement goes through here: stored HTML is sanitised again on the way out. */
export const displayHtml = (html: string) => sanitizeAgreementHtml(html).html;
