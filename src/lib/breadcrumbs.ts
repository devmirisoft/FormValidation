export type Crumb = { label: string; href: string | null };

const headings = new Map([
  ["fillForm", "Fill form"],
  ["projects", "Validation requests"],
  ["drug-receipt", "Drug receipt"],
  ["change-requests", "Change requests"],
]);

function heading(segment: string) {
  return headings.get(segment) ?? segment.charAt(0).toUpperCase() + segment.slice(1).replace(/[-_]/g, " ");
}

export function breadcrumbDefaults(segments: string[]) {
  const crumbs = segments.map<Crumb>((segment, index) => ({
    label: heading(segment),
    href: "/" + segments.slice(0, index + 1).map(encodeURIComponent).join("/"),
  }));
  const [root, id, section, detail, documentId] = segments;
  if (!id) return { crumbs, resolve: false };
  switch (root) {
    case "customers":
      if (id === "new") break;
      if (id === "agreement") {
        crumbs[1].label = "Universal agreement";
        if (section && section !== "history") crumbs[2] = { label: "Version", href: null };
        break;
      }
      crumbs[1].label = "Customer";
      if (section === "agreements" && detail && detail !== "new") crumbs[3].label = "Agreement";
      return { crumbs, resolve: true };
    case "projects":
    case "fillForm":
      crumbs[1].label = "Project";
      if (section === "accounts" && documentId && detail === "quotation") crumbs[4].label = "Quotation";
      if (section === "accounts" && documentId && detail === "proforma") {
        crumbs[3].href = null; // The proforma detail is reached from the project Accounts tab.
        crumbs[4].label = "Proforma invoice";
      }
      if (section === "validation" && detail) crumbs[3] = { label: "Validation step", href: null };
      return { crumbs, resolve: true };
    case "accounts":
      if (id !== "ledger" || !section) break;
      crumbs[1] = { label: "Ledgers", href: "/accounts?view=ledgers" };
      crumbs[2].label = "Customer";
      return { crumbs, resolve: true };
    case "staff":
      if (section !== "edit") break;
      crumbs[1] = { label: "Staff member", href: null };
      return { crumbs, resolve: true };
    case "reports":
      crumbs[1].label = "Report";
      return { crumbs, resolve: true };
  }
  return { crumbs, resolve: false };
}

export function breadcrumbSegments(path: string) {
  return path.split("/").filter(Boolean).map((segment) => {
    try {
      return decodeURIComponent(segment);
    } catch {
      return segment;
    }
  });
}
