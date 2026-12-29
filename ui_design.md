<!-- # UI Design — Omsons Filter Validation

Follow this for every screen, component and style change. Goal: **calm, data-first, professional**.
Think Linear / Stripe Dashboard / Vercel: restraint, generous whitespace, one accent colour, precise typography.
If a choice isn't covered here, pick the quieter option.

## 1. Principles

- **Restraint.** Brand colour is an accent, not a background. Most of the UI is white, slate and black text.
- **Hierarchy by size and spacing, not weight or colour.** Max font weight is 600.
- **Data first.** Numbers are the hero: large, tabular, aligned. Chrome recedes.
- **One way to do each thing.** Reuse components from `src/components/ui/`. Never restyle one-off.
- **Every colour has a job.** Brand = primary action / active state. Red = danger/overdue only. Never decorative.

## 2. Tokens (define once in `src/app/globals.css`, Tailwind v4 `@theme`)

```css
@theme {
  /* Brand (Omsons navy) — use sparingly */
  --color-brand-50:  #eef4fa;
  --color-brand-100: #d6e4f1;
  --color-brand-600: #12508c;   /* primary buttons, active nav, links, focus ring */
  --color-brand-700: #0e406f;   /* primary hover */

  /* Neutrals = Tailwind slate. Page bg slate-50, surfaces white, borders slate-200 */

  /* Status — text colour / background tint. Always paired with an icon + word */
  --color-success: #15803d;  --color-success-bg: #f0fdf4;
  --color-warning: #b45309;  --color-warning-bg: #fffbeb;
  --color-danger:  #b91c1c;  --color-danger-bg:  #fef2f2;

  /* Charts */
  --color-chart-1: #1757ac;   /* validated single-series bar colour; do NOT use brand-600 for data marks */

  --font-sans: "Inter", ui-sans-serif, system-ui, sans-serif;
  --radius-card: 0.75rem;     /* 12px */
  --radius-control: 0.5rem;   /* 8px */
}
```

Load Inter with `next/font/google` (weights 400, 500, 600 only). Never load 700–900 or a display font.

## 3. Typography

Exception: one script font is allowed only for typed signature images.

| Use | Class |
|---|---|
| Page title | `text-2xl font-semibold tracking-tight text-slate-900` |
| Page subtitle / meta | `text-sm text-slate-500` |
| Section heading | `text-sm font-semibold text-slate-900` (sentence case, no uppercase, no coloured pill) |
| Card label | `text-sm font-medium text-slate-500` |
| Hero number (KPI) | `text-3xl font-semibold tracking-tight text-slate-900 tabular-nums` |
| Body | `text-sm text-slate-700` |
| Table cell | `text-sm text-slate-700`, numbers `tabular-nums text-right` |
| Helper / caption | `text-xs text-slate-500` |

- **Sentence case everywhere** ("Payments awaiting review", not "PAYMENTS AWAITING REVIEW"). Only exception: table column headers may use `text-xs font-medium uppercase tracking-wide text-slate-500`.
- All numbers, money and dates use `tabular-nums`.
- Never use `font-bold`, `font-extrabold`, `font-black`.

## 4. Layout

- **App shell:** white **left sidebar** (240px, `border-r border-slate-200`) + white top bar (56px, `border-b border-slate-200`). Never a solid navy bar.
  - Sidebar: Omsons logo + "Filter Validation" at top; nav items `text-sm font-medium text-slate-600`, 36px tall, 8px radius, lucide icon 16px. Active item: `bg-brand-50 text-brand-600`. Show only modules the role can access.
  - Top bar: page breadcrumb left; global search, notifications bell, user menu (avatar + name + role) right. Logout lives inside the user menu.
- **Page:** `bg-slate-50`, content `max-w-7xl mx-auto px-6 py-8`.
  **List pages** (master lists and other full-page tables) drop the max width — `px-6 py-8` only — so the table
  uses the whole screen and gets the room freed by collapsing the sidebar. Dashboards, detail pages and forms keep `max-w-7xl`.
- **Page header:** title + subtitle left, page actions/filters right, `mb-8`.
- **Spacing scale:** 4px base. Use 4, 8, 12, 16, 24, 32, 48. Gap between cards `gap-4`; between sections `mt-10`.
- **Grids:** KPI tiles `grid-cols-1 sm:grid-cols-2 lg:grid-cols-4`; charts `lg:grid-cols-2`.

## 5. Components

**Card** — `bg-white border border-slate-200 rounded-[--radius-card] p-5`. No shadow (or `shadow-xs` max). **No coloured left/top borders. No tinted backgrounds** for emphasis.

**Stat tile** — label (card label style) → hero number → optional caption (`text-xs text-slate-500`) or delta. Optional 16px lucide icon top-right in `text-slate-400`. Whole tile is a link: `hover:border-slate-300 transition-colors`.

**Action queue item** — same as stat tile. When count > 0: number in slate-900 and a small `brand-600` dot next to the label. When 0: number replaced by `text-sm text-slate-400` "None" with a check icon. Not green, not celebratory.

**Status emphasis (overdue, failed, rejected)** — number in `text-danger` + `AlertTriangle` 14px + word ("Overdue · 16 invoices"). Card stays white. Never fill a whole card red/pink.

**Buttons** (height 36px, `rounded-[--radius-control] text-sm font-medium px-3.5`)
- Primary: `bg-brand-600 text-white hover:bg-brand-700` — max **one** per view.
- Secondary: `bg-white border border-slate-300 text-slate-700 hover:bg-slate-50`.
- Ghost: `text-slate-600 hover:bg-slate-100`.
- Destructive: secondary style with `text-danger`; solid red only in confirm dialogs.
- Icon + label: icon 16px, `gap-2`. Loading: spinner replaces icon, button disabled.

**Segmented control** (date ranges, view toggles) — `inline-flex p-1 bg-slate-100 rounded-lg`; items `text-sm font-medium px-3 py-1.5 rounded-md text-slate-600`; active `bg-white text-slate-900 shadow-xs`. Not a navy pill.

**Inputs / selects** — height 36px, `border-slate-300 rounded-[--radius-control] text-sm`, focus `ring-2 ring-brand-600/20 border-brand-600`. Label above (`text-sm font-medium text-slate-700 mb-1.5`), helper/error below (`text-xs`). Error: `border-danger` + message with icon. Required marker: `*` in slate-400.

**Forms (request form, masters)** — single column, `max-w-3xl`, sections separated by `border-t border-slate-200 pt-8 mt-8` with a section heading + one-line description. Related short fields side by side in a 2-col grid. Sticky footer bar with Save draft (secondary) / Print (ghost) / Submit (primary).

**Tables** — white card, header row `bg-slate-50 border-b`, rows 44px, `divide-y divide-slate-100`, row hover `bg-slate-50`.
No zebra stripes, no vertical borders. Numbers right-aligned. Pagination + count bottom right.
- **Column filters live in the header cell itself** — one header row, no separate filter row. The control replaces the
  title: text columns → text input with the column name as placeholder (`placeholder:text-slate-500`); enum columns →
  select whose empty option is the column name; date columns → date-range popover. Height 32px, `text-sm`, min width
  80px. Columns without a filter show the plain uppercase title.
- Filters apply live (300ms debounce for text). No "Apply" button. Active filters sync to the URL query string.
- One global search above the table (left) for fields not shown as columns (e.g. GSTIN); "Clear filters" ghost button
  appears only when any filter is active, with a count ("Clear 3 filters").
- Sorting cycles asc → desc → none. Filtered columns get a 14px sort button beside the control (up-down chevrons in
  slate-400 when unsorted, then up / down in slate-900); unfiltered columns sort by clicking the title.
- Below `md`: header cells show plain titles (still sortable); a "Filters" button opens a side sheet with the same controls.

**Badges (status pills)** — `inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium`, neutral by default (`bg-slate-100 text-slate-700`) with a 6px coloured dot for the state. Use tinted badges (`bg-success-bg text-success`) only for terminal states (Passed, Failed, Locked).

**Empty state** — centred in the card: 20px icon slate-400, one line `text-sm font-medium text-slate-900`, one line `text-sm text-slate-500`, optional secondary button.

**Modals** — max-w-lg, `rounded-xl`, title + description + actions right-aligned. **Toasts** — bottom-right, white card with icon, auto-dismiss 4s.

## 6. Data formatting

- Money: INR, `Intl.NumberFormat('en-IN')`. In tiles use compact Indian units: `₹25.35 L`, `₹1.36 Cr`, full value in a tooltip/title. In tables show full value `₹25,35,000`.
- Dates: `28 Nov 2026` in UI; `DD/MM/YYYY` only on printed documents. Relative time ("2h ago") in activity feeds with full timestamp on hover.
- Date-range captions must never run past today.
- Percentages: one decimal max; always show the counts beside them ("7 passed · 0 failed").
- Label scope explicitly when a figure ignores the date filter: caption "All time" or "As of today".

## 7. Charts

- Single series: bars `--color-chart-1`, ≤24px thick, 4px rounded data end, square at baseline, 2px gap. No legend; card title names the series.
- Gridlines `slate-100`, axis text `text-xs text-slate-500`, no axis lines except the baseline.
- Hover/focus tooltip on every mark; "View as table" toggle on every chart; keyboard-focusable marks.
- No pie/donut, 3D, gradients, dual axes. Multi-series uses a validated categorical palette — ask before adding one.


## 8. Icons & imagery

- lucide-react only, 16px in UI (20px in empty states), `stroke-width={1.75}`, colour inherits text.
- No emojis, illustrations or stock imagery in the app.

## 9. Copy

- Plain, short, sentence case. Address the user as "you".
- Buttons are verbs ("Submit request", "Approve change"), not "OK"/"Yes".
- No developer wording on screen ("Not date-filtered", "null", enum names like PO_RECEIVED → "PO received").
- Errors say what happened and what to do next.

## 10. Accessibility (non-negotiable)

- Text contrast ≥ 4.5:1; never convey state by colour alone (icon + word).
- Visible focus ring on every interactive element: `focus-visible:ring-2 ring-brand-600/40 ring-offset-2`.
- Real `<label htmlFor>`, `aria-describedby` for errors, keyboard-reachable everything, `prefers-reduced-motion` respected.
- Motion: 150ms ease-out on colour/opacity only. No bouncing, no scaling cards on hover.

## 11. Don'ts

- ❌ Solid navy header bars, navy page titles, navy section pills
- ❌ Coloured left borders on cards, tinted/pink card backgrounds for emphasis
- ❌ font-bold / extrabold / black, display fonts, ALL CAPS headings
- ❌ More than one primary button per view
- ❌ Heavy shadows, gradients, glassmorphism
- ❌ Raw enum values, mixed date formats, untabular numbers
- ❌ New colours outside the tokens above

## 12. Before finishing any UI task

1. Only tokens from section 2 used? No hard-coded hex in components.
2. Max weight 600? Sentence case? `tabular-nums` on figures?
3. Brand colour appears only on primary action, active nav, links, focus?
4. Status shown with icon + word, not colour alone?
5. Empty, loading and error states built?
6. Keyboard: can Tab through every control with a visible focus ring?
7. Checked at 375px, 768px and 1440px widths?

## 13. Tab transition

1. For tab transition there should be smooth sliding animation
2. slide should be with an 9% shadow effect -->


# UI Design Enhancement — Motion, Interaction & Visual Polish

Follow these rules across every screen, component and interaction. The objective is a **premium, modern, animated and professional dashboard** inspired by Linear, Stripe and high-quality SaaS applications.

Maintain the existing Omsons visual identity, typography and spacing system while introducing richer motion and a molten orange interaction accent.

## 1. Updated colour tokens

Keep the existing navy brand colour for primary actions and navigation.

Introduce molten orange exclusively for interactive hover states and subtle highlights.

```css
@theme {
  /* Molten orange interaction palette */
  --color-molten-50: #fff4eb;
  --color-molten-100: #ffe5d0;
  --color-molten-400: #ff9b50;
  --color-molten-500: #f47b20;
  --color-molten-600: #e96513;
  --color-molten-700: #c94d0c;

  /* Motion */
  --duration-fast: 150ms;
  --duration-normal: 250ms;
  --duration-smooth: 350ms;
  --duration-panel: 400ms;
}
```

Orange must not overpower the interface. Use it for hover borders, subtle backgrounds, active interaction indicators and focus feedback.

## 2. Animated sidebar navigation

The sidebar must support smooth animated expansion and collapse.

- Expanded width: 240px.
- Collapsed width: 72px.
- Animate width and content positioning smoothly.
- Use a 350–400ms ease-in-out transition.
- Icons remain fixed and properly aligned during expansion.
- Text labels fade and slide horizontally when appearing or disappearing.
- Tooltips appear on hover when collapsed.
- Main content automatically adjusts to the sidebar width.
- Avoid abrupt layout jumps or content reflow.

### Sidebar toggle interaction

When clicking the sidebar toggle:
1. Sidebar smoothly slides between expanded and collapsed states.
2. Main content shifts horizontally in sync.
3. Logo transitions into its compact version.
4. Navigation labels fade and slide out.
5. Icons remain visible throughout.

Active navigation items should retain the existing navy active-state styling.

## 3. Animated tab and page transitions

Every navigation change should feel like a smooth application transition rather than an instant content replacement.

- Use horizontal sliding transitions between pages.
- New page content slides in from the right.
- Previous page content exits towards the left.
- Use approximately 250–350ms duration.
- Apply a subtle 9% shadow effect during the transition to create depth.
- Fade content slightly during movement.
- Prevent overlapping pages and horizontal overflow.
- Keep the sidebar and top navigation stationary during page transitions.

Use a restrained motion curve such as:

```css
cubic-bezier(0.22, 1, 0.36, 1)
```

Do not animate every individual element unnecessarily.

## 4. Molten orange tile hover effects

Replace the existing greyish border-only hover effect on dashboard tiles and interactive cards.

On hover:

- Border transitions to molten orange.
- Introduce a very subtle molten-orange background tint.
- Add a soft orange ambient shadow.
- Icons can transition from slate to molten orange.
- Maintain the original tile dimensions.
- No excessive scaling, bouncing or flashing.

Example:

```css
.interactive-tile {
  transition:
    border-color 250ms ease,
    background-color 250ms ease,
    box-shadow 250ms ease;
}

.interactive-tile:hover {
  border-color: var(--color-molten-500);
  background-color: var(--color-molten-50);
  box-shadow: 0 4px 18px rgba(244, 123, 32, 0.09);
}
```

Apply consistently to:
- Dashboard KPI tiles.
- Action queue cards.
- Clickable summary cards.
- Interactive dashboard widgets.

Non-interactive cards should retain their normal appearance.

## 5. Dashboard — combined line and bar charts

Upgrade dashboard charts to support combined bar and line visualisations.

### Chart appearance

- Bars represent primary numerical metrics.
- Lines represent trends, progress or comparative metrics.
- Both should share the same chart area.
- Use a clean, restrained colour palette.
- Keep the existing chart typography and gridline styling.
- Use rounded bar tops.
- Use smooth line connections.
- Add small circular markers to line data points.
- Show a clear legend when multiple metrics are present.
- Display interactive tooltips on hover.

### Chart interactions

- Animate chart rendering on initial page load.
- Smoothly transition chart data when date filters change.
- Highlight the corresponding bar and line point on hover.
- Keep chart transitions subtle and professional.

Use a shared axis where metrics have compatible units. If they have different units or scales, use clearly labelled separate axes rather than misleading comparisons.

Retain the existing View as table functionality.

## 6. Custom dropdowns and select menus

Replace browser-default HTML dropdown appearances with a consistent custom-designed select component.

All dropdowns must visually match the existing input components.

### Closed state

- White background.
- Slate border.
- 8px corner radius.
- 36px height.
- Consistent internal padding.
- Chevron icon aligned to the right.

### Open state

- White floating menu.
- Rounded corners.
- Subtle shadow.
- Smooth fade and slide-down animation.
- Clear spacing between options.
- Active option highlighted with a subtle molten-orange tint.
- Selected option indicated with a check icon.

### Interaction

- Chevron rotates when opened.
- Menu closes when clicking outside.
- Escape closes the menu.
- Arrow keys navigate options.
- Enter selects the highlighted option.
- Maintain visible keyboard focus.

Use the same design for:
- Filter dropdowns.
- Date-range selectors.
- User-role selectors.
- Table column filters.
- Form selects.
- Dashboard controls.

Use accessible native select elements when appropriate, but ensure their appearance matches the design system. Use a custom listbox where richer menu animation and control are needed.

## 7. Global interaction and motion system

Apply a consistent motion language throughout the application.

| Interaction | Duration |
|---|---:|
| Button hover | 150ms |
| Tile hover | 250ms |
| Dropdown opening | 200ms |
| Sidebar transition | 400ms |
| Tab transition | 300ms |
| Modal opening | 250ms |
| Tooltip appearance | 150ms |

Use smooth ease-out transitions.

Avoid:
- Bouncing animations.
- Excessive scaling.
- Constant decorative animations.
- Large glowing shadows.
- Unnecessary parallax.
- Animations that delay user interaction.

Respect `prefers-reduced-motion` and provide immediate transitions when reduced motion is enabled.

## 8. Updated visual quality standards

The application must feel:

- Smooth and responsive.
- Premium and sophisticated.
- Consistent across all modules.
- Data-first, without unnecessary decoration.
- Visually engaging without becoming colourful or distracting.

Keep the existing typography, whitespace, card radius, table design, button hierarchy and accessibility standards.

## 9. Implementation requirements

- Reuse existing components from `src/components/ui/`.
- Use the existing project animation library if available; otherwise use CSS transitions or Framer Motion where appropriate.
- Avoid introducing unnecessary dependencies.
- Maintain existing business logic, API calls, permissions and data structures.
- Ensure sidebar and page transitions work on desktop and mobile.
- Test dropdowns with mouse, keyboard and touch.
- Ensure no layout shift or horizontal overflow during animations.

**Important:** These are UI enhancements, not a request to redesign the application from scratch. Preserve the established Omsons design language and improve the quality of its interactions.