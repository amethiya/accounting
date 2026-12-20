# T-1721: Web: the Reports centre (catalog, search, favourites), the shared report viewer, the confirmed export and print actions, and export/print on the existing books screens

**Module:** M9 Core reports · **Build step:** 17 · **Portal:** `Frontend/web` only
**Depends on:** T-1701 and T-1702 endpoints live; T-0806 (day book, ledgers, ledger statement, trial balance pages and widgets; `features/pick-report-range`); T-0411 WP-E (`features/export-statement-ledger`, `shared/lib/download.ts`, `shared/lib/export-format-pref.ts`) as the pattern reference.
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change; a contract gap goes back to `architect`.
**Followed by:** T-1722 → T-1723 → T-1724 → T-1725 → T-1726 → T-1727 (→ T-1728, blocked). A chain: all extend `entities/report`, the `reports` namespace, `router.tsx` and the viewer created here.
**PO defaults this ticket builds on:** HANDOFF §9.4 (export only after explicit confirmation), §4.4 (UI is convenience; server decides), §7.3 (tokens only), Q-UI-02 A, Q-UI-06 A; T-1701 D3/D4; **Q-RPT-01 blocked** (Sales/Store/Operator/Article see no Reports centre: they lack `reports.view`).

> **Tests are paused.** Verification is lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

One place to find every report a user may open: grouped like PRD §5, searchable, with favourites pinned on top. Every report screen shares one viewer frame (title, period, filters, actions) and the same Export (Excel/PDF, confirmed) and Print actions. The four books reports that already exist get those actions now.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Route** `/reports` → `ReportsCentrePage` (replaces `ComingSoonPage`; `RequirePermission reports.view` stays). Report pages live under `/reports/<slug>` (added by later tickets); the existing books pages keep their `/accounting/...` routes. `router.tsx`, `navItems.ts` are shared: additive edits, re-read first. | No broken links. |
| D2 | **`entities/report/`**: `model/registry.ts` maps each `REPORT_KEYS` entry to `{ titleKey, descriptionKey, group, path }` (`day_book` → `/accounting/day-book`, `ledger_statement` → `/accounting/ledgers` (pick a ledger), `ledger_balances` → `/accounting/ledgers`, `trial_balance` → `/accounting/trial-balance`; later tickets fill the rest); a key the catalog returns but the registry has no path for is **not shown** (and logs a dev warning). Queries `useReportCatalog()` (`['reports', companyId, 'catalog']`), `useToggleFavourite()` (optimistic, rollback on error). | Server says *what* the user may open, the web says *where* it is. |
| D3 | **Centre layout**: search box (filters titles/descriptions client-side, translated text), **Favourites** strip (cards) when any, then sections per group in T-1701 D4 order (Books, Financial statements, Party, Sales & purchase registers, Inventory, Banking) with cards: title, one-line description, star toggle, "Excel/PDF" hint when `canExport`. Empty search → friendly empty state. Keyboard: `/` focuses search, arrow keys move between cards, Enter opens, `f` toggles favourite. | PRD §4.11; Q-UI-06 A. |
| D4 | **`widgets/report-viewer/`**: `ReportViewer` frame = header (title, period/as-of subtitle, company name), a `filters` slot (pages pass `ReportFilterBar` from `features/pick-report-range` or their own), an `actions` area (Favourite star, Export, Print, each rendered only when the catalog says so for that key), a warnings area (`meta.warnings` → `warning`-token banners with `reports:warnings.<CODE>` text), loading skeleton, `ReportErrorState` for errors, and a `children` body. `ReportTable` = generic table for typed rows: column defs `{ key, header, align, render, kind }`, row kinds `data|group|subtotal|total` with indentation by `depth`, sticky header, numeric cells right-aligned with tabular figures, money via `shared/lib/money.ts` (lakh/crore), dates via `shared/lib/dates.ts` (DD-MM-YYYY), drill links via `render`. At 360 px the table scrolls horizontally **inside** its container (no page scroll), first column sticky. | One frame, many reports. |
| D5 | **`features/export-report/`**: `ExportReportButton` + `ExportReportDialog`: shows the report title and a read-only summary of the current filters, a format choice (Excel / PDF, default from `export-format-pref`), and the primary button **Download** (secondary Cancel). Only that button calls `POST /reports/:key/export` (or `/reports/stock/:key/export` when the registry marks the key `stock: true`) with `confirmed: true` and the page's current params; the dialog shows progress, then saves via `saveBlob`; errors map `REPORTS_EXPORT_TOO_LARGE` ("Too many rows — narrow the dates", with the limit), `REPORTS_PDF_UNAVAILABLE`, `REPORTS_EXPORT_NOT_CONFIRMED` (should not happen) and others through `errors:<CODE>`. | HANDOFF §9.4: the dialog is the confirmation. |
| D6 | **`features/print-report/`**: `PrintReportButton` calls the print route, opens the PDF blob in a new tab (`window.open(objectURL)`), revokes the URL later; popup blocked → falls back to download with a toast. | Browser print dialog from the PDF. |
| D7 | **`features/toggle-report-favourite/`**: star button with `aria-pressed`, label "Add to favourites" / "Remove from favourites". | |
| D8 | **Existing pages**: `DayBookPage`, `LedgersPage` (ledger balances), `LedgerStatementPage`, `TrialBalancePage` gain the viewer's actions (Favourite, Export, Print) for keys `day_book`, `ledger_balances`, `ledger_statement`, `trial_balance`, wired to their current filter state; their tables are **not** migrated to `ReportTable` in this ticket (only if trivial; say so in the PR). | Value now, low risk. |
| D9 | **Accept-Language** for exports: `shared/api` already sends the UI language; confirm the export/print requests carry it (the server labels the file in that language, T-1702 D1). | Files in the user's language. |
| D10 | **i18n and theme**: new namespace `reports` (`reports:centre.*`, `groups.*`, `items.<key>.title|description`, `viewer.*`, `export.*`, `print.*`, `favourite.*`, `warnings.*`), registered with the other namespaces; en + hi; no literal strings; tokens only. | |

## Scope: in

D1–D10.

## Scope: out

The new report pages (T-1722 onward). Migrating the four existing tables to `ReportTable` (optional, D8). Dashboards (M10). Admin portal.

## Data changes / Endpoints

None new. Consumes T-1701 #1–#3 and T-1702 #1–#4.

## Permission keys (UI gating only)

`reports.view` (route, nav); per-key `canExport`/`canPrint` from the catalog; the server enforces everything.

## Acceptance criteria

1. As `demo-business-owner`: `/reports` shows Books (Day book, Ledger, Ledger balances) and Financial statements (Trial balance) cards; search "trial" leaves one card; starring Trial balance moves it into Favourites and survives a reload.
2. On `/accounting/trial-balance`, Export → dialog shows the period and view; Download produces an `.xlsx` (and PDF) named `trial_balance_<from>_<to>`; Cancel sends no request (network tab); Print opens the PDF in a new tab.
3. As `demo-auditor`: same centre, Export works. As `demo-data-entry-operator`: no Reports nav item and `/reports` shows the no-access page.
4. A ledger statement export over the row cap shows the "narrow the dates" message with the limit.
5. 360 px: centre cards stack; the trial-balance table scrolls inside its container; no horizontal page scroll.
6. Dark mode and the alternate brand restyle everything (no literal colours: grep).
7. lint, typecheck, build, `pnpm i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live Playwright pass on your own scratch stack (own Postgres, Redis, API and Vite ports, never the reserved ones) for AC 1–6; close the Playwright browser when done; stop your own processes by PID.

## Feature registry (added by architect, step 41)

The feature search registry (`packages/shared/src/feature-registry/`, T-4101–T-4103) already holds a `planned` entry for each report key this ticket ships (ids `web.reports.<reportKey>`, e.g. `web.reports.sales_register`). When a report becomes reachable: set its entry to `status: 'available'`, set `route` to the new path, add guide steps and tips (en + hi, 3–6 steps), drop `plannedNote` and `interimFeatureId`, and register every new static route (the web lint registry check fails otherwise). New screens without a planned entry (e.g. `/outstanding/*` tabs) get new entries. One feature, one entry: synonyms never create duplicates.
