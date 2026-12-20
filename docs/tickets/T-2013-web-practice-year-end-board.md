# T-2013: Web: Practice year-end board (firm-wide year-end and ITR pack status)

**Module:** M11 + M47 · **Build step:** 20 · **Portal:** `Frontend/web` only (practice mode)
**Depends on:** **T-2012** (chain: shared `router.tsx`, `navTree.ts`, `shell.json`), **T-2006 endpoint live (merged)**. T-1915 (practice GST board: practice-mode page precedent, firm-scope API client), T-1813 (practice list patterns), T-4015 (practice redesign), T-4101–T-4105.
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend change.
**Files (owned):** `pages/practice-year-end/` (`PracticeYearEndPage.tsx`, `index.ts`), `entities/practice-year-end/` (hooks, query keys, `YearEndBoardStatusChip`). **Shared, additive only (re-read before writing):** `shared/api/practice.ts` (or the firm-scope API module in use: one call), `app/router/router.tsx` (route `/practice/year-end`), `widgets/app-shell/navTree.ts` + `shell.json` (practice section leaf), `shared/i18n/locales/{en,hi}/practice.json`, `errors.json` en + hi, `packages/shared/src/feature-registry/entries/web/practice.ts`.
**Followed by:** — (last ticket of the module).
**PO defaults this ticket builds on:** Q-YE-08 A, product vision (500–1,000 clients per firm), `docs/design-system.md` §6, §7, §10, §13.

> **Tests are paused.** Verification is lint (includes the feature-registry route check), typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

In year-end season a practice partner opens one page and sees, for every client, whether the books for the year are closed and whether the ITR working papers went out final — and jumps straight into any client's year-end page to act.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Route and nav**: `/practice/year-end` (practice mode, firm scope; gated like the practice clients list), nav practice section leaf **Year-end status** (icon `CalendarCheck`), after the GST status board leaf. | Practice work lives in practice mode. |
| D2 | **Page** (design-system §10 list recipe): `PageHeader` title "Year-end status", description "See which clients' books are closed and whose ITR working papers are ready."; FY select (start year; default the previous FY, label "FY 2025-26"); summary stat tiles (Clients · Closed · Open · Final pack exported · Provisional only · No books) that act as filters; filter bar (status, search by name or PAN); data table: Client (name, entity type, PAN) · Year (the client's own FY label) · Books (status chip: `Closed` success with date and closer / `Open — year ended` warning / `In progress` neutral / `No books` muted) · ITR papers (`Final` success with date / `Provisional` warning / `Not exported` neutral) · Last activity (relative) · action **Open** (switches acting context to the client and navigates to `/accounting/year-end/:fyId` or, if no FY row, the client's dashboard). Paginated 50/page. | A season checklist with one-click entry into each client. |
| D3 | **Acting context switch** reuses `features/switch-acting-context` (as the GST board and practice clients list do); deep link after switch. | No new navigation mechanism. |
| D4 | **States, theme, responsive, money**: skeleton rows, `ApiErrorState`, empty state ("No clients yet. Add a client to start." with link to `/practice/clients` for permitted users); tokens only; at 360 px rows become cards; no figures on this page (status only, T-2006 D2). | design-system §10, §13, §14. |
| D5 | **Feature registry** (`entries/web/practice.ts`): `web.practice.yearEnd` (route `/practice/year-end`, mode `practice`, `allOf` as the practice clients list, related `web.accounting.yearEnd`, `web.reports.itrPack`), synonyms en: "year end status", "year-end board", "clients year end", "which clients closed books", "books closed clients", "ITR status of clients", "ITR readiness", "year end tracker", "closing status all clients", "ITR season"; hi: "साल बंद की स्थिति", "क्लाइंट वर्ष समापन", "ITR स्थिति", "year end status"; guide 4 steps (open Practice → Year-end status; pick the year; filter Open or Not exported; open a client to close the year or export its papers). | One feature, one entry. |

## Scope: in

D1–D5; error keys en + hi for `PRACTICE_YEAR_END_FY_INVALID`; `DECISIONS.md` `## T-2013`.

## Scope: out

Bulk close or bulk export. Figures on the board.

## Data changes / Endpoints

None new. Consumes T-2006 #1.

## Permission keys (UI gating only; the server enforces)

Firm scope with `company.view` (as the practice clients list).

## Acceptance criteria

1. As `demo-ca-manager` in practice mode: nav shows **Year-end status**; the page for the previous FY lists Demo Company A as Closed / Final (after T-2002 and T-2005 live checks) and other engaged clients as Open or No books; tile counts equal the API summary and clicking a tile filters.
2. **Open** on a client switches acting context and lands on that client's year-end page for that year.
3. Search by PAN finds the client; `status=not_exported` filter works and survives reload (URL state).
4. `demo-ca-staff` without firm-wide reach sees only assigned clients; in company mode the leaf is absent and the route shows the no-permission page.
5. Feature search: "which clients closed books", "ITR status of clients", "साल बंद की स्थिति" each return one entry.
6. Light and dark, 1366 / 768 / 360 px, no horizontal scroll; hi fully translated; no hard-coded colours.
7. lint (incl. registry check), typecheck, build, `pnpm i18n:check` pass; `DECISIONS.md` `## T-2013`.

## Verification (tests paused)

lint, typecheck, build, `pnpm i18n:check`; Playwright on your own scratch stack for AC 1–6; close the browser and stop your own processes by PID when done.
