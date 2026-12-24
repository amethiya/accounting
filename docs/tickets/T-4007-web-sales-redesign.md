# T-4007: Web: Sales area redesign (lists, document pages, entry screens, dialogs)

**Module:** UX redesign, both portals · **Build step:** 40 · **Portal:** `Frontend/web`
**Depends on:** T-4006.
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4008 (chain).
**PO defaults:** `docs/design-system.md` §6, §7, §10 (page recipes), HANDOFF §4.4, §7.3, §9 (money), Q-UI-06 A, Q-UX-08 A, Q-UX-09 A.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and a live check. **Visual and layout change only: no behaviour, API call, validation or permission change.** A behaviour bug found on the way goes back to `architect` as a note in the PR, not a silent fix.

## Goal

Apply the design system to every Sales screen (invoices, quotations, sales orders, delivery challans, credit notes, recurring invoices): list pages with a proper header, filter bar and data table with page totals; document pages that read like a clean invoice with one obvious next action; entry screens split into clear sections with live totals and a sticky action bar; destructive dialogs that spell out consequences.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Section frame** (`widgets/sales-layout`): `PageHeader` (icon, title "Sales", description from `shell:nav.sections.sales.description`, primary action "New invoice" / the current tab's "New …" when permitted, `tabs` = the existing feature-gated `TabNav`). Tab gating logic unchanged. | List recipe. |
| D2 | **Lists** (`widgets/sales-document-list`, credit-note and recurring lists): `FilterBar` (search, status, party, date range — whatever filters exist today, now as controls + chips + Clear all + result count), `DataTable` v2 with `tableId` per list (`sales.invoices`, `sales.quotations`, `sales.orders`, `sales.challans`, `sales.creditNotes`, `sales.recurring`), column chooser, `meta.kind` on every column, status as `StatusChip` via `statusTone('sales', …)`, amounts `formatMoney` right-aligned, a **Page total** row for the amount/outstanding columns (`sumMoney` over the visible rows, label "Page total", Q-UX-09 A), `EmptyState` page/search variants, `PageSkeleton list`. | Design doc §6, §10. |
| D3 | **Document pages** (`pages/sales-invoice`, `pages/sales-documents` details, `pages/sales-credit-note`, `pages/sales-recurring`): `PageContainer default`; `usePageCrumb(documentNumber or "Draft")`; header card (number, `StatusChip`, party name with GSTIN, document/due dates, amount `2xl tabular-nums`, balance due when relevant); action bar with **one primary action by state** (e.g. Submit for review / Post / Issue / Record payment) and the rest in a "More" menu, destructive items last with danger tone; body cards: lines table (HSN, qty, rate, discount, taxable, GST, amount; right-aligned), tax summary and `SalesTotalsPanel` right-aligned; right column on ≥ xl for review timeline/panel, payments panel and print/share; stacks below on smaller screens. | Detail recipe. |
| D4 | **Entry screens** (`widgets/sales-document-entry`, `widgets/credit-note-entry`, `widgets/recurring-schedule-form`): `FormSection`s "Party and dates", "Items", "Taxes and totals", "Notes and terms" (only those the form has), `FormGrid columns={2}`, the line grid keeps its keyboard behaviour, `SalesTotalsPanel` sticky on ≥ xl, `FormActions` sticky (Cancel start; Save draft and the primary submit/post end). | Entry recipe. |
| D5 | **Dialogs** (sales `features/*/ui`: post, issue, void, discard, copy, convert, close order, create credit note, quotation outcome, print, recurring profile): void/discard/close use `ConfirmDialog tone="danger"` with `consequences` (e.g. "The invoice is reversed in the books and stock returns"); multi-field dialogs keep Dialog or move to `Drawer size="md"` when they hold more than 4 fields; texts reuse existing keys where possible. | Overlays rule. |
| D6 | `entities/sales-document/ui` (badges, totals panel) adopt `StatusChip` and tabular numbers; no logic change. | |
| D7 | i18n `sales` namespace (en, hi): additive keys for new labels (section titles, consequences, page total); remove keys left unused. | |

## Scope: in

`widgets/sales-layout`, `widgets/sales-document-list`, `widgets/sales-document-entry`, `widgets/credit-note-entry`, `widgets/recurring-schedule-form` (also used by expenses: keep its props stable), `pages/sales-*`, `entities/sales-document/ui`, the sales `features/*/ui` listed in D5, `sales` namespace (en, hi), additive `shared/lib/status-tone.ts` entries.

## Scope: out

Review widgets inside the page (restyled in T-4015), payments panel internals (T-4010), behaviour, endpoints, PDFs.

## Data changes / Endpoints

None.

## Permission keys (UI gating only, unchanged)

`sales.view`, `sales.create`, `sales.edit`, `sales.delete`, `sales.approve`, `sales.share`, `sales.export` exactly as the pages gate them today.

## Acceptance criteria

1. `/sales/invoices` (owner): header with New invoice, tabs, filter bar with chips, table with status chips, right-aligned amounts in lakh/crore format, Page total row, column chooser remembered after reload.
2. An invoice page shows the header card, one primary action matching its state, More menu, lines and totals; ≥ 1280px the review/payments column sits on the right.
3. New invoice: sections, sticky totals, sticky action bar; creating, saving a draft and submitting still work exactly as before (same network calls).
4. Void an invoice: danger confirm with consequences; result unchanged.
5. Quotations/orders/challans/credit notes/recurring pages follow the same patterns.
6. As `demo-sales-user`: same gating as before (no new buttons).
7. 360px (no horizontal page scroll; tables scroll inside their container), dark mode, example-partner brand; no raw colours (grep).
8. lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live Playwright pass on your own scratch stack (never reserved ports) for AC 1–7; before/after screenshots in the PR. Close the Playwright browser; stop your own processes by PID. DECISIONS.md lines under `## T-4007`.
