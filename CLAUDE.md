# CLAUDE.md — Omsons Filter Validation

Role-based web app for Omsons Glassware's filter validation service: dealer master, staff master,
filter validation request form, agreement, accounts, protocol, drug receipt, validation process,
final closure and reports.

Stack: Next.js (App Router) + TypeScript + Tailwind + Prisma.

## UI work — read the design system first

Before creating or changing ANY UI (pages, components, layouts, styles, Tailwind classes, forms,
tables, dashboards, charts, copy shown to users):

1. Read `ui_design.md` in the project root, in full.
2. Follow it exactly. If something isn't covered there, choose the quieter, simpler option.
3. Before finishing, run the checklist in section 12 of `ui_design.md` and fix anything that fails.

Do not restate or override `ui_design.md` rules from memory — the file is the source of truth.
If a request conflicts with it, point out the conflict and ask before deviating.
