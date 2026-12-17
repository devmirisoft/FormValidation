import ExcelJS from "exceljs";
import { getCurrentUser } from "@/src/lib/auth";
import { can } from "@/src/lib/permissions";
import { formatDate } from "@/src/modules/dashboard/admin/types";
import { isYmd } from "@/src/modules/reports/dates";
import { LEDGER_TYPE_LABELS } from "@/src/modules/accounts/schema";
import { getLedger } from "@/src/modules/accounts/queries";

const notFound = () => Response.json({ error: "Not found" }, { status: 404 });
// Indian digit grouping (same format as report exports).
const INR = '[>=10000000]"₹"#\\,##\\,##\\,##0.00;[>=100000]"₹"#\\,##\\,##0.00;"₹"#,##0.00';
const excelDay = (ymd: string) => new Date(`${ymd}T00:00:00Z`);

/** Ledger statement as XLSX: the same period, opening balance, rows and running balance as the screen. */
export async function GET(request: Request, ctx: RouteContext<"/api/accounts/documents/[type]/[id]/xlsx">) {
  const user = await getCurrentUser();
  if (!user || !can(user, "accounts", "view")) return notFound();
  const { type, id } = await ctx.params;
  if (type !== "statement" || id.length > 64) return notFound();
  const q = new URL(request.url).searchParams;
  const from = isYmd(q.get("from") ?? undefined) ? q.get("from") : null;
  const to = isYmd(q.get("to") ?? undefined) ? q.get("to") : null;
  const ledger = await getLedger(user, id, { from, to });
  if (!ledger) return notFound();

  const wb = new ExcelJS.Workbook();
  wb.creator = "Omsons Filter Validation";
  const ws = wb.addWorksheet("Statement");
  ws.addRow([`Statement of account: ${ledger.customer.name}`]).font = { size: 14, bold: true };
  ws.addRow(["Customer code", ledger.customer.customerCode]);
  ws.addRow(["Period", `${from ? formatDate(excelDay(from)) : "Beginning"} to ${to ? formatDate(excelDay(to)) : "today"}`]);
  ws.addRow([]);
  const head = ws.addRow(["Date", "Type", "Reference", "Narration", "Project", "Due date", "Debit", "Credit", "Balance"]);
  head.font = { bold: true };
  const money = (row: ExcelJS.Row, cols: number[]) => cols.forEach((c) => (row.getCell(c).numFmt = INR));
  const opening = ws.addRow([from ? excelDay(from) : null, "Opening balance", "", "", "", null, null, null, ledger.opening.toNumber()]);
  money(opening, [9]);
  for (const r of ledger.rows) {
    const row = ws.addRow([
      excelDay(r.date), LEDGER_TYPE_LABELS[r.type], r.reference, r.narration, r.project?.number ?? "",
      r.dueDate ? excelDay(r.dueDate) : null,
      Number(r.debit) || null, Number(r.credit) || null, r.balance.toNumber(),
    ]);
    money(row, [7, 8, 9]);
  }
  const closing = ws.addRow([null, "Closing balance", "", "", "", null, null, null, ledger.closing.toNumber()]);
  closing.font = { bold: true };
  money(closing, [9]);
  [1, 6].forEach((c) => (ws.getColumn(c).numFmt = "d mmm yyyy"));
  [12, 16, 18, 40, 12, 12, 14, 14, 16].forEach((w, i) => (ws.getColumn(i + 1).width = w));

  const filename = `statement-${ledger.customer.customerCode.replace(/[^A-Za-z0-9-]+/g, "-")}.xlsx`;
  return new Response(new Uint8Array(await wb.xlsx.writeBuffer()), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
