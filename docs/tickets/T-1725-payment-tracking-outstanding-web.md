# T-1725: Web: Outstanding — receivables and payables (party-wise and bill-wise ageing as at any date) and due-date lists

**Module:** M49 Payment tracking · **Build step:** 17 · **Portal:** `Frontend/web` only
**Depends on:** **T-1724 merged** (chain); T-1710 endpoints live; T-1612 (record receipt/payment dialogs, if merged: used as the "Record receipt/payment" action).
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change.
**Followed by:** T-1726.
**PO defaults this ticket builds on:** Q-ACC-10 A (four buckets), T-1710 D1–D9, Q-BNK-03 A ("On account" column), Q-RPT-01 blocked (Sales User sees no Outstanding section yet).

> **Tests are paused.** Verification is lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

"Who owes me, whom do I owe, what is due this week" on one screen each, with ageing as at any date, drill from party to bills to documents, and a direct path to record the money.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Navigation**: a new nav item **Outstanding** (`nav.outstanding`, icon from the existing icon set, `permission: 'reports.view'`, company mode) placed after Banking; route `/outstanding` with `OutstandingLayout` tabs **Receivables** (`/outstanding/receivables`, shown when the catalog has `receivables`), **Payables** (`/outstanding/payables`, catalog `payables`), **Due dates** (`/outstanding/due-dates`); index redirects to the first visible tab. Registry paths: `receivables`, `payables`, `due_dates`. Reports centre cards link here. `navItems.ts`, `router.tsx` additive. | PRD §4.10 is its own module; the owner's daily screen. |
| D2 | **Receivables / Payables page**: summary tiles at top (Total outstanding, Overdue, Not due, On account) from `totals`; filter bar: As at (date, default today; future disabled), Basis (Due date · Bill date), View (By party · By bill), search, Overdue only, minimum amount; all in the URL. | T-1710 D3–D7. |
| D3 | **Party view table**: Party (link → bill view filtered to that party), GSTIN, Not due, 0–30, 31–60, 61–90, 90+ (bucket headers from `AGEING_BUCKETS` + translated labels), On account (muted; tooltip "Advances, opening balances and receipts not matched to bills"), Net outstanding, Oldest due / max overdue days; negative amounts shown with a "Cr"/"refund due" hint; sort by clicking headers (server sort keys only). Row action menu: View bills, Party statement (→ T-1726 route; hidden until it exists), Record receipt/payment (T-1612 dialog when present and the user holds the banking create key), and placeholders T-1727 fills (Send reminder, Add follow-up). | Collections workflow. |
| D4 | **Bill view table**: Number (document link by module `view`), Date, Due date, Party, Amount, Adjustments, Received/Paid, Balance, Days overdue (`danger` token text when > 90, `warning` when > 30, plus the number itself), Bucket chip; filter by bucket via clicking a bucket tile/header. | |
| D5 | **Due dates page**: side switch (Receivable · Payable, each shown only if the catalog has it), window picker (This week · Next 7 days · This month · custom ≤ 92 days), "Include overdue"; an Overdue block first, then day groups with day totals; each row as D4. | T-1710 D8; mobile parity later (M37). |
| D6 | **Export/Print/Favourite** via the T-1721 viewer actions with current params. | |
| D7 | **i18n/theme**: namespace `reports` keys `outstanding.*`, `dueDates.*`, `ageing.buckets.*`; nav label in `shell`; en + hi; tokens only; 360 px: tiles wrap, tables scroll inside container, filters in a sheet. | |

## Scope: in

D1–D7.

## Scope: out

Send reminder and follow-ups (T-1727). Party statement page (T-1726). Settling on-account amounts (Q-BNK-03, blocked). Sales User access (Q-RPT-01, blocked).

## Data changes / Endpoints

None new. Consumes T-1710 #1–#3; T-1612 dialogs if present.

## Permission keys (UI gating only)

`reports.view` (nav, route), catalog entries `receivables` / `payables` / `due_dates`; banking create keys for the record action; module `view` keys for document links.

## Acceptance criteria

1. Scratch DB with the T-1710 AC setup: as at 20 May, Receivables by party shows Sharma Traders 15,900.00 in 0–30; switching to By bill shows INV-A (19 days) and INV-B (10 days).
2. After B1 is posted, reload: Sharma 3,900.00; as-at 14 Apr shows 15,900.00 again.
3. Basis "Bill date" removes the Not-due column and re-ages from bill dates.
4. Due dates for May lists INV-A on 1 May and INV-B on 10 May (when open).
5. Payables shows a posted bill and a payable expense for one supplier.
6. As `demo-sales-user` and `demo-store-user`: no Outstanding nav item. As `demo-auditor`: Outstanding visible and read-only (no record action).
7. Export downloads with the current as-at and view; 360 px usable; dark mode and alternate brand fine; lint, typecheck, build, `pnpm i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live Playwright pass on your own scratch stack for AC 1–7; close the browser; stop your own processes by PID.

## Feature registry (added by architect, step 41)

The feature search registry (`packages/shared/src/feature-registry/`, T-4101–T-4103) already holds a `planned` entry for each report key this ticket ships (ids `web.reports.<reportKey>`, e.g. `web.reports.sales_register`). When a report becomes reachable: set its entry to `status: 'available'`, set `route` to the new path, add guide steps and tips (en + hi, 3–6 steps), drop `plannedNote` and `interimFeatureId`, and register every new static route (the web lint registry check fails otherwise). New screens without a planned entry (e.g. `/outstanding/*` tabs) get new entries. One feature, one entry: synonyms never create duplicates.
