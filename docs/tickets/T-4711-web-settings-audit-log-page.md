# T-4711: Web portal: Settings > Audit log page (filters, table, diff drawer, export)

**Module:** M0.4 Audit log viewer · **Build step:** 47 · **Portal:** `Frontend/web`, `packages/shared` (feature registry, web settings entries)
**Depends on:** T-4701 (`GET /audit`, `/audit/facets`, `/audit/:id`, contracts in `@books/shared` `audit`), T-4702 (`POST /audit/export`).
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused. No backend change.
**Files (owned):** `Frontend/web/src/shared/api/audit.ts` (new, + export from `shared/api/index.ts`); `Frontend/web/src/entities/audit-entry/` (new: `model/queries.ts` (list, detail, facets hooks), `lib/labels.ts` (action, record-type and field label helpers), `ui/AuditDiffTable.tsx`, `ui/AuditActionLabel.tsx`, `index.ts`); `Frontend/web/src/widgets/audit-log/` (new: `ui/AuditLogFilters.tsx`, `ui/AuditLogTable.tsx`, `ui/AuditEntryDrawer.tsx`, `index.ts`); `Frontend/web/src/features/export-audit-log/` (new); `Frontend/web/src/pages/settings-audit/` (new: `SettingsAuditPage.tsx`, `index.ts`); `Frontend/web/src/shared/i18n/locales/{en,hi}/audit.json` (new namespace). **Shared, additive only (re-read before writing):** `Frontend/web/src/app/router/router.tsx` (one `settings/audit` child), `Frontend/web/src/pages/settings/useSettingsSections.ts` (one section), settings nav labels in `locales/{en,hi}/settings.json`, the i18n namespace list, `packages/shared/src/feature-registry/entries/web/settings.ts` (one entry), `DECISIONS.md`.
**PO defaults this builds on:** §12u Q-AUD-02 (BIG), Q-AUD-03 (default range), Q-AUD-05 (labels), Q-AUD-06 (actor display); `docs/design-system.md` §6, §10 (List page, Settings page), §12, §13.

> **Tests are paused.** Verification is lint (incl. registry check), typecheck, build, `pnpm i18n:check`, AC walk-through in code (PO rule 2026-10-28).

## Goal

An owner, auditor or CA acting in a client company opens Settings > Audit log and answers "who changed what, and when": filter by dates, person, kind of change and record, scan a clean table, open any entry to see a field-by-field before and after, and export the filtered list for their working papers.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Route** `/settings/audit` inside `SettingsLayout` (company mode), guarded by `RequirePermission permission="audit.view"`; section key `audit`, placed last in `useSettingsSections` with `show: canAudit` (`usePermission('audit.view')`). Shown to client-side and firm staff alike (no `clientSide` check). | Brief: under settings; Accountant/Manager does not hold `audit.view` and never sees it. |
| D2 | **Layout** (design-system §10 List page inside the Settings frame): page header "Audit log", description "Every change made in this company, who made it and when. Entries cannot be edited or deleted.", primary action **Export** (only with `audit.export`). Filters bar: date range (presets Today, Last 7 days, Last 30 days (default), This FY, Custom; Indian `dd-MM-yyyy`), User (from facets), Area (action prefix grouped by module: Sales, Purchase, Banking, Expenses, Accounting, Inventory, GST, Masters, Users and access, Settings, Sign-in, Other), Action (from facets, narrowed by Area), Record type (from facets), Record ID (text). Filters live in the URL query string; "Clear filters" resets to the default range. | Shareable, back-button friendly. |
| D3 | **Table** columns: When (`dd-MM-yyyy HH:mm` IST, full timestamp in a tooltip), User (name; "System" for null actor; email in tooltip), Action (label, D6), Record (record-type label + short id, monospace), Summary (first two diff rows as "Field: old → new", "+N more"). Server pagination 50 per page with page size 25/50/100; sticky header; row click or Enter opens the drawer. Empty: "No changes recorded for these filters." with Clear filters; loading skeleton rows; error Alert with Retry. 360 px: cards instead of table (When, User, Action, Record). | design-system §6. |
| D4 | **Drawer** (`AuditEntryDrawer`, right side, focus-trapped, Esc closes): header = action label + timestamp; metadata list (User, email, IP address, Record type and ID, Request ID); **Changes** = `AuditDiffTable` (Field, Before, After; removed values struck through with `--color-danger-*` tokens, added in `--color-success-*` tokens, no hard-coded colours; long values wrap; "Value not recorded" when `valuesWithheld`); `detailsHidden` → info Alert "Details are hidden in this view." When `sameRequestCount > 0`: link "Show N more changes from the same action" that sets the `requestId` filter. When the record is a voucher and the user can open accounting: link "Open voucher edit history" to the existing voucher page. Previous / Next buttons move through the current page. | Field-level diff, the core of the brief. |
| D5 | **Export** (`features/export-audit-log`): button opens a confirm dialog (format CSV or Excel, the active filters listed, "The export is recorded in the audit log."), sends `confirmed: true`, downloads the blob; `AUDIT_EXPORT_TOO_LARGE` shows the server message inline in the dialog. | Same confirm pattern as report exports. |
| D6 | **Labels (Q-AUD-05):** `entities/audit-entry/lib/labels.ts`: record types via `audit:entity.<type>` with a humanised fallback (`sales_document` → "Sales document"); actions via `audit:action.<action>` for the ~40 most common (sign-in, posted, edited, discarded, approved, invited, role changed, settings changed …), else module label + humanised verb (`banking.document.posted` → "Banking · document posted"); field names humanised (`legalName` → "Legal name") with an `audit:field.<name>` override list for GSTIN, PAN, HSN etc. Every `t()` call with a dynamic key passes a `defaultValue`, so `i18n:check` stays clean. en + hi. | 120+ action names without hand-writing each. |
| D7 | **Feature registry**: one entry `web.settings.audit` (screen, category settings, route `/settings/audit`, `allOf: ['audit.view']`, mode company), en + hi. Synonyms: audit log, audit trail, activity log, change history, edit log, who changed what, who deleted, history of changes, user activity, log of changes, Companies Act audit trail; hi: ऑडिट लॉग, ऑडिट ट्रेल, गतिविधि लॉग, बदलाव का इतिहास, किसने क्या बदला. Guide (4–5 steps): open Settings > Audit log; pick dates; narrow by user, area or record; open an entry to see before and after; Export for working papers. Tip: "Entries cannot be edited or deleted." Related: `web.settings.users`, `web.settings.access`. | Feature search rule; one entry. |
| D8 | Money is not formatted in the diff (values arrive as text from the server); numbers are shown as recorded. Theme tokens only; `Intl` date formatting with `en-IN` / `hi-IN`. | One formatter on the server (T-4701 D5). |

## Scope: in

D1–D8; `DECISIONS.md` lines under `## T-4711`.

## Scope: out

Document "History" entry points and the practice-mode activity page (T-4712). Admin portal (T-4721). Backend. Printing the log. Saved filter presets.

## Data changes / Endpoints

None. Consumes `GET /audit`, `GET /audit/facets`, `GET /audit/:id`, `POST /audit/export`.

## Permission keys

Page: `audit.view` (company scope; server-enforced, `RequirePermission` client-side). Export button: `audit.export`.

## Acceptance criteria

1. Business owner and auditor see "Audit log" in Settings; an Accountant/Manager or Sales User does not, and `/settings/audit` shows the not-permitted state for them.
2. Default view lists the last 30 days, newest first, with names in the User column; changing any filter updates the URL and the list; reload keeps the filters.
3. Opening a company-profile change shows Field / Before / After rows; a banking allocation change shows nested fields as `allocations…`; Esc closes; Previous/Next move through rows.
4. "Show N more changes from the same action" filters to that request.
5. Export (CSV and Excel) asks for confirmation and downloads a file; auditors can export, a CA manager (view only) sees no Export button.
6. Empty, loading and error states render per design-system; 360 px shows cards, no horizontal page scroll.
7. No hard-coded colours (grep for `#`, `rgb(` in new files finds none); all strings in en + hi; `i18n:check` passes.
8. Feature search for "change history", "activity log" or "किसने क्या बदला" finds the one `web.settings.audit` entry; registry check reports 0 issues.
9. lint, typecheck, build pass.

## Verification (tests paused)

lint (incl. registry check), typecheck, build, `pnpm i18n:check`; AC walk-through in code. Log build-start / build-done in `docs/build-log.md`.
