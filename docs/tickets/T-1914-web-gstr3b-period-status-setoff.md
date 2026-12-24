# T-1914: Web: GSTR-3B working, return status (prepared / filed / reopen, drift), returns calendar, set-off journal and payment drafts

**Module:** M12 GST working data · **Build step:** 19 · **Portal:** `Frontend/web` only
**Depends on:** **T-1913** (chain), T-1907, T-1908 and T-1909 endpoints live.
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend change.
**Files (owned):** `pages/gst-gstr3b/` (`Gstr3bPage`); `widgets/gstr3b-tables/` (3.1, 3.2, 4, 5, 6.1 and the set-off matrix); `widgets/gst-books-check/`; `widgets/gst-returns-calendar/`; `features/transition-gst-return/` (prepare, unprepare, mark filed, reopen dialogs); `features/view-gst-drift/` (drift drawer); `features/create-gst-vouchers/` (set-off and payment dialogs); `entities/gst/` (additive: `GstReturnStatusChip`, hooks `useGstr3b`, `useGstReturns`, `useGstReturnPeriod`, `useGstDrift`); `shared/api/gst.ts` (additive). **Shared, additive only (re-read before writing):** `router.tsx`, `navTree.ts` + `shell.json`, `gst.json` en + hi, `errors.json`, `enums.json`, `entries/web/gst.ts`, `widgets/gst-return-cards` (status chips and 3B link wiring, additive), `pages/gst/GstCentrePage.tsx` (insert the returns calendar, additive), `pages/gst-gstr1/Gstr1Page.tsx` (add the status bar from D4, additive), `features/export-gst-return` (add the 3B formats, additive).
**Followed by:** T-1915 (chain).
**PO defaults this ticket builds on:** T-1907 D1–D7, T-1908 D3–D6, T-1909 D1–D5, Q-GST-15 A / Q-GST-17 A / Q-GST-19 A (built on recommendation), Q-GST-28 A, `docs/design-system.md` §6, §7, §10, §12.

> **Tests are paused.** Verification is lint (includes the feature-registry route check), typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

The accountant reads a GSTR-3B laid out like the portal form, sees how credit is set off and the cash to pay, checks it against the ledgers, records that the return was filed (with the ARN), is warned if anything changes afterwards, and books the month's GST set-off and challan payment as drafts in two clicks. The GST centre becomes a filing calendar for the year.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Route and nav**: `/gst/gstr3b?period=` (company mode, `gst.view`), nav leaf **GSTR-3B**. Centre and GSTR-1 link here. | — |
| D2 | **3B page** (§10 detail/report recipe): `PageHeader` (title "GSTR-3B working", description "Summary return with tax payable, input credit and the cash to pay.", primary action by status (D4), More menu: Export Excel (`gst.export`), Print PDF (`gst.print`), Create set-off journal, Record tax payment), period picker; a basis caption ("Input credit: only what suppliers reported in GSTR-2B" / "Books") with fallback warning "No GSTR-2B uploaded for this month — showing credit from your books" linking to `/gst/gstr2b`. Tables as cards in portal order: **3.1** (five rows × Taxable, IGST, CGST, SGST, Cess), **3.2** (POS rows), **4** (A1–A5, B1–B2, C, D1–D2 with short labels and an info tooltip quoting the plain meaning; A5/B1 tooltip explains blocked credit shown and reversed), **5** (Inter/Intra × Exempt+Nil / Non-GST), **5.1** (zeros with "Enter on the portal if applicable"), **6.1** (liability, credit used per head, cash) and a **set-off matrix** (from-head × to-head grid) with "Suggested by the order in rule 88A; you may change it on the portal". "Not claimed this period" panel lists deferred credit with a link to the 2B page filtered to Missing in 2B. | Familiar layout; every number explained. |
| D3 | **Books check** (`widgets/gst-books-check`): table Line (Output / Input / RCM) × head with Working, Ledgers, Difference; non-zero differences in `warning` with likely reasons from the API and links to the ledger statement (`/accounting/ledgers/:id?from&to`, gated by the ledger route's keys). Collapsed when all zero ("Books agree with the working"). | Catches journals to tax ledgers. |
| D4 | **Return status bar** (on both GSTR-1 and GSTR-3B pages, `features/transition-gst-return`): status chip (Open neutral, Prepared `info`, Filed `success`), due date (overdue `danger`), filed on + ARN. Actions: Open → **Mark as prepared** (`gst.edit`); Prepared → **Mark as filed** (`gst.approve`; dialog: filed on (date, default today, not before the period start, not after today), ARN (optional, 15 characters, upper-cased), note) and **Back to open** (`gst.edit`); Filed → **Reopen** (`gst.approve`, reason ≥ 10 chars, danger styling). Text in the file dialog: "Record that you filed this return on the GST portal. This does not file anything." Version conflict → reload prompt. | Q-GST-17 A / Q-GST-28 A. |
| D5 | **Drift** (`features/view-gst-drift`): when `driftCount > 0`, a `warning` banner on the page "3 documents changed after this return was filed" with **View changes** → drawer listing Added / Removed / Changed documents (number, date, party, before → after totals) and the totals delta; guidance "Report these in the next return's amendment tables on the GST portal" and a link "Lock this period in Accounting settings" (`/accounting/settings`, `accounting.edit` holders). | No silent changes to filed periods. |
| D6 | **Set-off and payment** (`features/create-gst-vouchers`): **Create set-off journal** dialog shows the lines preview (built client-side from the 3B view's `t61` utilisation and liability, the same rule as T-1909 D1) and date (default period end) → `POST /gst/gstr3b/:period/vouchers { kind: 'setoff' }` → success toast with **Open draft** (`/accounting/vouchers/:id`); `GST_SETOFF_EXISTS` → "A set-off entry already exists" + Open. **Record tax payment** dialog: bank/cash ledger picker (existing ledger combobox filtered to cash/bank), amount (default cash payable, Indian format), date, challan/CPIN → `{ kind: 'payment' }`. A `books_check_difference` warning is shown in the success toast. Both actions need `gst.create` + `accounting.create`. The status bar shows links to the created vouchers (from `setoffVoucherId` / `paymentVoucherId`). | Q-GST-19 A: drafts only, reviewed and posted by the user. |
| D7 | **Returns calendar** on the centre (`widgets/gst-returns-calendar`): FY selector; a table of months (or quarters) × GSTR-1 / GSTR-3B status chips with due dates, overdue highlight, drift icon; clicking a cell opens that working. The centre return cards now show real status chips and enable the 3B link. | The year at a glance. |
| D8 | **Export menu** gains `returnType="gstr3b"` items: Excel workbook, Print PDF (opens the PDF in a new tab). | Reuses T-1912's feature. |
| D9 | **Feature registry**: convert `web.gst.gstr3b` to available (route `/gst/gstr3b`, related `web.gst.gstr1`, `web.gst.gstr2b_match`). Synonyms en: "GSTR-3B", "GSTR3B", "3B", "3B summary", "monthly GST return", "GST payable", "GST liability", "net GST payable", "tax payable", "ITC set off", "GST set-off journal", "GST payment entry", "GST challan entry", "mark return filed", "ARN"; hi: "GSTR-3B", "जीएसटीआर-3बी", "जीएसटी देय", "सेट ऑफ", "gst challan entry", "रिटर्न फाइल दर्ज करें"; guide 6 steps (pick period → check basis and 2B → read 3.1 and 4 → see 6.1 cash → create set-off/payment drafts and post them → mark filed with ARN after filing on the portal) + tips (filing is on the portal; changes after filing appear as a warning). The calendar is part of `web.gst.home` (no own entry); add "GST due dates", "filing calendar", "return status", "GST calendar" to `web.gst.home` synonyms instead. | One feature, one entry. |
| D10 | **i18n/theme/responsive** as T-1911 D8; enums `enums:gstReturnStatus.*`; 3B row labels as `gst:gstr3b.t31.a` … with plain-language tooltips; at 360 px the tables become stacked head-wise cards (each row shows its five amounts as a list). | — |

## Scope: in

D1–D10; error keys for every T-1907/T-1908/T-1909 reason (en + hi).

## Scope: out

Practice board (T-1915). Admin rules (T-1916). Interest/late fee computation. Filing.

## Data changes / Endpoints

None new. Consumes T-1907 #1–#3, T-1908 #1–#7, T-1909 #1.

## Permission keys (UI gating only)

`gst.view`, `gst.edit` (prepare/unprepare), `gst.approve` (file/reopen), `gst.export`, `gst.print`, `gst.create` + `accounting.create` (vouchers), `accounting.view` (voucher links), `accounting.edit` (period-lock link).

## Acceptance criteria

1. With the T-1907 data: `/gst/gstr3b?period=2026-09` shows tables equal to `GET /gst/gstr3b`; 4A(5)/4B(1) tooltips explain blocked credit; the set-off matrix has no CGST→SGST cell; cash payable equals the API.
2. With a manual journal to Output CGST, the books check expands showing a CGST difference of 100.00 with a ledger link.
3. As `demo-ca-staff`: **Mark as prepared** works; **Mark as filed** is not shown. As the CA manager: Mark as filed with ARN → Filed chip with date and ARN; then voiding a September invoice shows the drift banner and the drawer lists it; Reopen requires a reason.
4. **Create set-off journal** → toast with Open draft; the draft has the expected lines and balances; a second click → "already exists" with Open. **Record tax payment** with the HDFC ledger → draft payment voucher.
5. Centre calendar for FY 2026 shows September GSTR-1/3B statuses and overdue earlier months; clicking a cell opens the right working.
6. Export Excel downloads; Print PDF opens a branded PDF.
7. `demo-auditor`: sees 3B, exports and prints, no status or voucher actions.
8. Feature search: "3B", "GST set-off journal", "GST challan entry", "GST due dates", "जीएसटी देय" return the right single entry.
9. Light/dark, 1366/768/360 without horizontal scroll; hi translated; no hard-coded colours.
10. lint (incl. registry check), typecheck, build, `pnpm i18n:check` pass; `DECISIONS.md` `## T-1914`.

## Verification (tests paused)

lint, typecheck, build, `pnpm i18n:check`; Playwright on your own scratch stack for AC 1–9; close the browser and stop your own processes by PID when done.
