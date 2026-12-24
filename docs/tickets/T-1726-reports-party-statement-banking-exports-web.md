# T-1726: Web: party statement page, and export/print on the BRS and cheque register screens

**Module:** M9 Core reports · **Build step:** 17 · **Portal:** `Frontend/web` only
**Depends on:** **T-1725 merged** (chain); T-1711 and T-1709 endpoints live; T-1613 (cheque register screen) and T-1614 (reconciliation/BRS screen) merged (if either is not, build the party statement part only and tell `architect`).
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change.
**Followed by:** T-1727.
**PO defaults this ticket builds on:** T-1711 D1–D4; **Q-RPT-04 blocked** (no balance confirmation letter); T-1709 D2–D4.

> **Tests are paused.** Verification is lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

Open any customer's or supplier's statement of account for a period with its open bills, from Outstanding, registers or Masters, and download or print it. Add the missing file actions to the BRS and cheque register screens.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Route** `/reports/party-statement?partyId&dateFrom&dateTo` (`reports.view`; catalog check for `party_statement`); registry path filled. Party picker (combobox over active parties, showing type and GSTIN) at the top; without `partyId` the page shows only the picker. | Linkable from everywhere. |
| D2 | **Layout**: party block (name, GSTIN, address, type), opening row, entries table (Date, Type, Number → voucher; Document → its screen when the user holds that module's `view`; Particulars; Narration; Debit; Credit; Balance Dr/Cr), totals, closing; then "Open items as at <dateTo>" (toggle, default on) with bucket totals and On account; for a `both` party, two open-items blocks. | T-1711 D1–D3. |
| D3 | **Entry points**: Outstanding party row action (T-1725 D3 placeholder now live), register party links (T-1723 D4 now live), Masters party detail panel ("Statement" link, gated by `reports.view`; additive edit in the masters detail widget, re-read first). | Drill paths PRD §4.11 expects. |
| D4 | **No letter.** No "Balance confirmation" button or text anywhere (Q-RPT-04 blocked). | |
| D5 | **Banking files**: on the cheque register screen (T-1613) and the reconciliation/BRS screen (T-1614), add Export and Print through the T-1721 features with keys `cheque_register` (params = current filters) and `brs` (`bankAccountId`, `asOf`), shown per the catalog (`reports.export`/`reports.print` + `banking.view`). Edit only the toolbar area of those pages. | T-1607/T-1614 deferred these to M9. |
| D6 | **i18n/theme**: `reports:partyStatement.*`; en + hi; tokens only; 360 px usable. | |

## Scope: in

D1–D6.

## Scope: out

Balance confirmation letter (Q-RPT-04). Emailing the statement (reminders are T-1727; full-statement email is M23). Bulk statements.

## Data changes / Endpoints

None new. Consumes T-1711 #1, T-1709 #1–#4.

## Permission keys (UI gating only)

`reports.view` + catalog entries; module `view` keys for document links; banking catalog entries for D5.

## Acceptance criteria

1. Sharma Traders, April: entries and closing match T-1711 AC 1; open items list INV-B 3,900.00 after B1; voucher and invoice links open the right screens.
2. Reached from Outstanding (party row), from the sales register (party link) and from the Masters party panel.
3. PDF and Excel export download; the PDF shows no signature or confirmation wording.
4. Cheque register Export uses the current filters; BRS Export/Print for HDFC at 30 Apr matches the screen.
5. 360 px usable; dark mode and alternate brand fine; lint, typecheck, build, `pnpm i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live Playwright pass on your own scratch stack for AC 1–5; close the browser; stop your own processes by PID.

## Feature registry (added by architect, step 41)

The feature search registry (`packages/shared/src/feature-registry/`, T-4101–T-4103) already holds a `planned` entry for each report key this ticket ships (ids `web.reports.<reportKey>`, e.g. `web.reports.sales_register`). When a report becomes reachable: set its entry to `status: 'available'`, set `route` to the new path, add guide steps and tips (en + hi, 3–6 steps), drop `plannedNote` and `interimFeatureId`, and register every new static route (the web lint registry check fails otherwise). New screens without a planned entry (e.g. `/outstanding/*` tabs) get new entries. One feature, one entry: synonyms never create duplicates.
