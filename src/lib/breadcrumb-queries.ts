import { breadcrumbDefaults, type Crumb } from "./breadcrumbs";
import { db } from "@/src/lib/db";
import { can } from "@/src/lib/permissions";
import { customerScopeWhere, type ScopeUser } from "@/src/lib/scope";
import { getProforma, getQuotation } from "@/src/modules/accounts/queries";
import { visibleTo } from "@/src/modules/agreement/queries";
import { sectionTitle, sectionViews } from "@/src/modules/reports/definitions";
import { projectScopeWhere } from "@/src/modules/request-form/queries";
import { getStaffMember } from "@/src/modules/staff/queries";

async function customerName(user: ScopeUser, id: string) {
  const row = await db.customer.findFirst({
    where: { AND: [await customerScopeWhere(user), { id }] },
    select: { name: true },
  });
  return row?.name;
}

function setLabel(crumb: Crumb, label: string | undefined, fallback: string) {
  crumb.label = label ?? fallback;
  if (!label) crumb.href = null;
}

export async function resolveBreadcrumbs(user: ScopeUser, segments: string[]): Promise<Crumb[]> {
  const { crumbs, resolve } = breadcrumbDefaults(segments);
  if (!resolve) return crumbs;
  const [root, id, section, documentType, documentId] = segments;

  switch (root) {
    case "customers": {
      if (id === "new") break;
      const name = can(user, "customerMaster", "view") ? await customerName(user, id) : undefined;
      setLabel(crumbs[1], name, "Customer");
      if (section === "agreements" && documentType && documentType !== "new") {
        const agreement = name && can(user, "agreement", "view") ? await db.agreement.findFirst({
          where: { id: documentType, customerId: id, ...visibleTo(user) },
          select: { number: true, version: true },
        }) : null;
        setLabel(crumbs[3], agreement ? `${agreement.number} v${agreement.version}` : undefined, "Agreement");
      }
      break;
    }
    case "fillForm":
    case "projects": {
      const project = can(user, "requestForm", "view") ? await db.project.findFirst({
        where: { id, ...await projectScopeWhere(user) },
        select: { number: true },
      }) : null;
      setLabel(crumbs[1], project?.number, "Project");
      if (root !== "projects") break;

      if (section === "accounts" && documentId && ["quotation", "proforma"].includes(documentType)) {
        const canView = project && can(user, "accounts", "view");
        if (documentType === "quotation") {
          const quotation = canView ? await getQuotation(user, id, documentId) : null;
          setLabel(crumbs[4], quotation ? `${quotation.number} v${quotation.version}` : undefined, "Quotation");
        } else {
          const proforma = canView ? await getProforma(user, id, documentId) : null;
          setLabel(crumbs[4], proforma?.number, "Proforma invoice");
        }
      }
      break;
    }
    case "accounts":
      if (id === "ledger" && section) {
        const name = can(user, "accounts", "view") ? await customerName(user, section) : undefined;
        setLabel(crumbs[2], name, "Customer");
      }
      break;
    case "staff":
      if (section === "edit") {
        const member = user.role === "ADMIN" ? await getStaffMember(id) : null;
        setLabel(crumbs[1], member?.name, "Staff member");
      }
      break;
    case "reports":
      setLabel(crumbs[1], sectionTitle(sectionViews(id, user.role)), "Report");
      break;
  }
  return crumbs;
}
