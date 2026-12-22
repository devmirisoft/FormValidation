"use server";

import { headers } from "next/headers";
import { log, requestContext } from "@/src/lib/audit";
import { getCurrentUser } from "@/src/lib/auth";
import { reportFor } from "./definitions";
import { auditMeta, parseQuery } from "./engine";

/** Printing hands the report over like a download does, so it is audited the same way. */
export async function logReportPrint(reportId: string, params: Record<string, string>, rowCount: number): Promise<void> {
  const user = await getCurrentUser();
  const def = user && reportFor(reportId, user.role);
  if (!user || !def) return;
  const q = parseQuery(def, user.role, params);
  await log({
    userId: user.id,
    action: "REPORT_EXPORTED",
    entity: "Report",
    entityId: def.id,
    meta: auditMeta(def, q, "print", Number.isInteger(rowCount) && rowCount >= 0 ? rowCount : null),
    ...requestContext(await headers()),
  });
}
