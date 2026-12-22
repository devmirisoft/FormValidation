import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown, ChevronUp } from "lucide-react";
import { buttonClass } from "./Button";
import { card, focusRing, iconProps, tableHeadCell } from "./styles";

export type Column<T> = {
  key: string;
  header: string;
  /** Numbers and money go right, with tabular-nums. */
  align?: "left" | "right";
  /** Optional cell visibility and layout classes, shared by header and body. */
  className?: string;
  cell: (row: T) => ReactNode;
  /** Makes the title a sort link; dir is this column's current sort. */
  sort?: { href: string; dir: "asc" | "desc" | null };
  /** Compact control that replaces the title in the header cell (ui_design.md §5). Plain title below md. */
  filter?: ReactNode;
  /** Totals row content. The row is drawn when any column has one. */
  footer?: ReactNode;
};

export type Pagination = {
  page: number;
  pageSize: number;
  total: number;
  /** URL for another page, keeping the current filters. */
  hrefFor: (page: number) => string;
};

type Noun = [singular: string, plural: string];

type Props<T> = {
  caption: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  /** Makes the whole row a link; the first column's content becomes the link text. */
  rowHref?: (row: T) => string;
  /** Shown inside the card when there are no rows. */
  empty: ReactNode;
  /** Above the table: global search, "Clear filters", the small-screen "Filters" button. */
  toolbar?: ReactNode;
  toolbarClassName?: string;
  /** For the count bottom right: ["customer", "customers"] → "3 customers" / "1–25 of 132 customers". */
  noun: Noun;
  pagination?: Pagination;
};

/** ui_design.md §5 table: white card, 44px rows, no stripes, count + pagination bottom right. Server component. */
export function DataTable<T>({ caption, columns, rows, rowKey, rowHref, empty, toolbar, toolbarClassName, noun, pagination }: Props<T>) {
  const hasFilters = columns.some((c) => c.filter);
  const hasFooter = rows.length > 0 && columns.some((c) => c.footer !== undefined);
  return (
    <div className={`${card} overflow-hidden`}>
      {toolbar && <div className={`border-b border-slate-200 p-4 ${toolbarClassName ?? ""}`}>{toolbar}</div>}
      {rows.length === 0 && !hasFilters ? (
        empty
      ) : (
        <div className="relative overflow-x-auto">
          {/* Columns can override the default single-line cells. Wider tables scroll inside the card. */}
          <table className="w-full text-sm whitespace-nowrap">
            <caption className="sr-only">{caption}</caption>
            <thead className="border-b border-slate-200 bg-slate-50 text-left">
              <tr>
                {columns.map((c) => (
                  <th
                    key={c.key}
                    scope="col"
                    aria-sort={c.sort?.dir === "asc" ? "ascending" : c.sort?.dir === "desc" ? "descending" : undefined}
                    className={`${tableHeadCell} ${c.align === "right" ? "text-right" : ""} ${c.className ?? ""}`}
                  >
                    {c.filter ? (
                      <>
                        <span className="md:hidden">{c.sort ? <SortLink header={c.header} {...c.sort} /> : c.header}</span>
                        <div className="hidden items-center gap-0.5 font-normal tracking-normal normal-case md:flex">
                          <div className="min-w-20 flex-1">{c.filter}</div>
                          {c.sort && <SortButton header={c.header} {...c.sort} />}
                        </div>
                      </>
                    ) : c.sort ? (
                      <SortLink header={c.header} {...c.sort} />
                    ) : (
                      c.header
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 && (
                <tr>
                  <td colSpan={columns.length} className="whitespace-normal">{empty}</td>
                </tr>
              )}
              {rows.map((row) => {
                const href = rowHref?.(row);
                return (
                  <tr key={rowKey(row)} className="relative h-11 transition-colors duration-150 ease-out hover:bg-slate-50">
                    {columns.map((c, i) => {
                      const align = c.align === "right" ? "text-right tabular-nums" : "text-left";
                      if (i === 0) {
                        return (
                          <th key={c.key} scope="row" className={`px-4 font-normal text-slate-700 ${align} ${c.className ?? ""}`}>
                            {href ? (
                              // The ::after overlay stretches the link over the whole row.
                              <Link href={href} className={`rounded-sm after:absolute after:inset-0 after:content-[''] ${focusRing}`}>
                                {c.cell(row)}
                              </Link>
                            ) : (
                              c.cell(row)
                            )}
                          </th>
                        );
                      }
                      return (
                        <td key={c.key} className={`px-4 text-slate-700 ${align} ${c.className ?? ""}`}>
                          {c.cell(row)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
            {hasFooter && (
              // Totals: weight 600 and a top rule, never bold (ui_design.md §3).
              <tfoot className="border-t border-slate-300 font-semibold text-slate-900">
                <tr className="h-11">
                  {columns.map((c, i) => {
                    const align = c.align === "right" ? "text-right tabular-nums" : "text-left";
                    return i === 0 ? (
                      <th key={c.key} scope="row" className={`px-4 font-semibold ${align} ${c.className ?? ""}`}>{c.footer}</th>
                    ) : (
                      <td key={c.key} className={`px-4 ${align} ${c.className ?? ""}`}>{c.footer}</td>
                    );
                  })}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
      {pagination ? (
        pagination.total > 0 && <Pager {...pagination} noun={noun} />
      ) : (
        rows.length > 0 && (
          <p className="border-t border-slate-100 px-4 py-2.5 text-right text-xs tabular-nums text-slate-500">
            {rows.length} {rows.length === 1 ? noun[0] : noun[1]}
          </p>
        )
      )}
    </div>
  );
}

/** Column title that cycles sort asc → desc → none. The chevron shows only on the sorted column. */
function SortLink({ header, href, dir }: { header: string; href: string; dir: "asc" | "desc" | null }) {
  const Chevron = dir === "desc" ? ChevronDown : ChevronUp;
  return (
    <Link href={href} scroll={false} className={`inline-flex items-center gap-1 rounded-sm hover:text-slate-900 ${focusRing} ${dir ? "text-slate-900" : ""}`}>
      {header}
      {dir && <Chevron size={14} strokeWidth={1.75} aria-hidden />}
      <span className="sr-only">{dir ? `, sorted ${dir === "asc" ? "ascending" : "descending"}` : ", sort"}</span>
    </Link>
  );
}

/** Sort control beside a header filter: up-down chevrons when unsorted, then up / down. Same asc → desc → none cycle. */
function SortButton({ header, href, dir }: { header: string; href: string; dir: "asc" | "desc" | null }) {
  const Icon = dir === "asc" ? ChevronUp : dir === "desc" ? ChevronDown : ChevronsUpDown;
  return (
    <Link
      href={href}
      scroll={false}
      className={`inline-flex h-8 w-5 shrink-0 items-center justify-center rounded-sm hover:text-slate-900 ${focusRing} ${dir ? "text-slate-900" : "text-slate-400"}`}
    >
      <Icon size={14} strokeWidth={1.75} aria-hidden />
      <span className="sr-only">{`Sort by ${header.toLowerCase()}${dir ? `, sorted ${dir === "asc" ? "ascending" : "descending"}` : ""}`}</span>
    </Link>
  );
}

function Pager({ page, pageSize, total, hrefFor, noun }: Pagination & { noun: Noun }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = Math.min(total, (page - 1) * pageSize + 1);
  const to = Math.min(total, page * pageSize);
  const link = (target: number, label: string, icon: ReactNode) =>
    target < 1 || target > pages ? (
      <span aria-disabled className={buttonClass("ghost", "pointer-events-none px-2 opacity-40")}>
        {icon}
        <span className="sr-only">{label}</span>
      </span>
    ) : (
      <Link href={hrefFor(target)} className={buttonClass("ghost", "px-2")} aria-label={label}>
        {icon}
      </Link>
    );
  return (
    <nav aria-label="Pagination" className="flex items-center justify-end gap-2 border-t border-slate-100 px-4 py-2">
      <p className="text-xs tabular-nums text-slate-500">
        {from}–{to} of {total} {total === 1 ? noun[0] : noun[1]}
      </p>
      {pages > 1 && (
        <>
          {link(page - 1, "Previous page", <ChevronLeft {...iconProps} />)}
          {link(page + 1, "Next page", <ChevronRight {...iconProps} />)}
        </>
      )}
    </nav>
  );
}
