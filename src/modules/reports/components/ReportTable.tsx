import type { ReactNode } from "react";
import { Flag } from "lucide-react";
import { Badge } from "@/src/components/ui/Badge";
import { DataTable, type Column, type Pagination } from "@/src/components/ui/DataTable";
import { caption as captionClass, iconProps } from "@/src/components/ui/styles";
import { formatDateTime } from "@/src/modules/dashboard/admin/types";
import { formatCell, type Cell, type TableColumn, type TableModel } from "../table";
import { availableOnce } from "../types";

type Row = TableModel["rows"][number];

type Props = {
  model: TableModel;
  caption: string;
  noun: [string, string];
  empty: ReactNode;
  /** Sort link for a column's sort key; omit to make the table unsortable. */
  sortFor?: (key: string) => { href: string; dir: "asc" | "desc" | null };
  pagination?: Pagination;
  /** Anchor for the chart's "Other" bar. */
  id?: string;
};

/** A report table: rows lead to the projects behind them; numbers right-aligned; totals in the footer row. */
export function ReportTable({ model, caption, noun, empty, sortFor, pagination, id }: Props) {
  const columns: Column<Row>[] = model.columns.map((c, i) => ({
    key: c.key,
    header: c.header,
    align: c.numeric ? "right" : "left",
    sort: c.sort && sortFor ? sortFor(c.sort) : undefined,
    cell: (r) => <CellView cell={r.cells[i]} wide={c.wide} badge={c.badge} />,
    footer: model.totals ? <CellView cell={model.totals[i]} /> : undefined,
  }));
  return (
    <div id={id} className="scroll-mt-20">
      <DataTable
        caption={caption}
        columns={columns}
        rows={model.rows}
        rowKey={(r) => r.key}
        rowHref={(r) => r.href}
        empty={empty}
        noun={noun}
        pagination={pagination}
      />
      {model.notes.length > 0 && model.rows.length > 0 && <p className={`${captionClass} mt-2`}>{model.notes.join(" · ")}</p>}
    </div>
  );
}

function CellView({ cell, wide, badge }: { cell: Cell; wide?: boolean; badge?: TableColumn["badge"] }) {
  const text = formatCell(cell);
  if (cell.t === "pending") {
    const why = availableOnce([cell.module]);
    return (
      <span className="text-slate-500" title={why}>
        <span aria-hidden>—</span>
        <span className="sr-only">{why}</span>
      </span>
    );
  }
  if (cell.t === "text" && cell.v === null) return <span className="text-slate-500">{text}</span>;
  if (badge === "stage") return <Badge dot={false}><Flag {...iconProps} />{text}</Badge>;
  if (badge === "outcome") return <Badge>{text}</Badge>;
  if (cell.t === "date" && cell.v) return <span className="tabular-nums" title={formatDateTime(cell.v)}>{text}</span>;
  if (wide) return <span className="block max-w-64 truncate" title={text}>{text}</span>;
  return <>{text}</>;
}
