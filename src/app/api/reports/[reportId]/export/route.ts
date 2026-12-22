import { log, requestContext } from "@/src/lib/audit";
import { getCurrentUser } from "@/src/lib/auth";
import { can } from "@/src/lib/permissions";
import { reportFor } from "@/src/modules/reports/definitions";
import {
  auditMeta,
  countListRows,
  describeFilters,
  MAX_EXPORT_ROWS,
  parseQuery,
  pendingFor,
  runReport,
} from "@/src/modules/reports/engine";
import { toCsv, toXlsx } from "@/src/modules/reports/export";
import { groupedTable, listTable } from "@/src/modules/reports/table";
import { availableOnce } from "@/src/modules/reports/types";

const text = (message: string, status: number) =>
  new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" } });

/**
 * CSV / XLSX of a report: the same query as the page (same scope, filters, sort and role-based column removal),
 * so the file holds exactly what the user sees. Every download is audited.
 */
export async function GET(request: Request, ctx: RouteContext<"/api/reports/[reportId]/export">) {
  const user = await getCurrentUser();
  const { reportId } = await ctx.params;
  const def = user && can(user, "reports", "view") ? reportFor(reportId, user.role) : null;
  if (!user || !def) return text("Not found", 404);

  const url = new URL(request.url);
  const format = url.searchParams.get("format");
  if (format !== "csv" && format !== "xlsx") return text("Choose a CSV or Excel download.", 400);

  const q = parseQuery(def, user.role, Object.fromEntries(url.searchParams));
  const pending = pendingFor(def, q);
  if (pending.length) return text(`${availableOnce(pending)}. There is nothing to download yet.`, 409);
  // Refuse oversized lists before loading them. Grouped reports have one row per group, always far fewer.
  if (def.kind === "list" && (await countListRows(user, def, q)) > MAX_EXPORT_ROWS) {
    return text(`This download would have more than ${MAX_EXPORT_ROWS.toLocaleString("en-IN")} rows. Narrow the filters and try again.`, 413);
  }

  const [result, filters] = await Promise.all([runReport(user, def, q, MAX_EXPORT_ROWS), describeFilters(user, def, q)]);
  if (result.status !== "ok") return text(`${availableOnce(result.modules)}.`, 409);
  // Drill links mean nothing in a file.
  const table =
    result.kind === "list"
      ? listTable(user.role, result.rows)
      : def.kind === "grouped"
        ? groupedTable(def, result, () => "")
        : null;
  if (!table) return text("This report couldn't be built. Try again.", 500); // a list report always returns a list

  await log({
    userId: user.id,
    action: "REPORT_EXPORTED",
    entity: "Report",
    entityId: def.id,
    meta: auditMeta(def, q, format, table.rows.length),
    ...requestContext(request.headers),
  });

  const header = { title: def.title, filters, generatedAt: new Date(), generatedBy: user.name ?? user.email ?? "User" };
  const filename = `omsons-${def.id}-${q.today}.${format}`;
  const headers = { "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "private, no-store" };
  if (format === "csv") {
    return new Response(toCsv(header, table), { headers: { ...headers, "Content-Type": "text/csv; charset=utf-8" } });
  }
  return new Response(new Uint8Array(await toXlsx(header, table)), {
    headers: { ...headers, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  });
}
