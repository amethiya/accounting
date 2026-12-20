# T-1907: GSTR-3B working (tables 3.1, 3.2, 4, 5, 6.1 with set-off), books check, Excel export and PDF print

**Module:** M12 GST working data · **Build step:** 19
**Depends on:** **T-1902 merged** (`buildGstr1Working`), **T-1906 merged** (`listInwardDocuments`, `getItcForPeriod`). T-1702 (`lib/excel.ts`, `lib/pdf.ts`, branded report PDF template). No migration.
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files (owned):** `modules/gst/{gst.gstr3b.compute.ts,gst.gstr3b.service.ts,gst.gstr3b.controller.ts,gst.gstr3b.routes.ts,gst.gstr3b.export.ts,gst.books-check.ts}`; `modules/gst/templates/gstr3b-pdf.ts`; `gst.routes.ts` (register); `packages/shared/src/gst/returns/{gstr3b,setoff}.ts` (+ exports). `modules/accounting/{accounting.service,accounting.ledger-defaults}.ts` **additive only**: `peekLedgerDefaults` (D6) and `getLedgerMovements(ctx, ledgerIds, from, to) → { ledgerId, debit, credit }[]` (one grouped query in the accounting repository; posted vouchers only). **Shared, additive only:** error reasons, error catalog, audit contract, `errors.json` en + hi both portals.
**Followed by:** T-1908 (snapshot), T-1909 (set-off entries), T-1914 (web).
**PO defaults this ticket builds on:** Q-GST-07 A / Q-PUR-04 A (RCM liability and credit in the period of the document), Q-PUR-02 A (ineligible and reversal tax went to cost), Q-PUR-20 A (import of services under RCM, supplier in 96), Q-EXP-05 A ("No GST" lines are not supplies). **BIG, built on recommendation:** **Q-GST-14** (ITC basis, via T-1906 D7), **Q-GST-15** (blocked and reversal credit shown in 4A and reversed in 4B(1)), **Q-GST-16** (late credit notes do not reduce 3.1). This ticket adds **Q-GST-15** to `docs/big-decisions.md`.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks below.

## Goal

Give the accountant a ready GSTR-3B for the month or quarter: outward tax, reverse-charge tax, input credit (claimed safely per the 2B match), exempt inward supplies, and the payment table showing how credit is set off and how much cash is payable, with a check against the ledgers so differences surface before filing.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **3.1** from the GSTR-1 working (never recomputed): **(a)** taxable outward = B2B + B2CL + B2CS (net of netted credit notes) − CDNR − CDNUR(`B2CL`), per head; **(b)** zero-rated = EXP − CDNUR(`EXPWP`) (taxable, IGST, cess); **(c)** nil-rated + exempt from Table 8 (taxable only); **(d)** inward RCM = RCM lines of posted bills/expenses dated in the period (taxable + tax per head); **(e)** non-GST outward from Table 8. **3.1.1** (e-commerce operator) zeros. Late credit notes excluded (Q-GST-16 A). | 3B must agree with GSTR-1. |
| D2 | **3.2** inter-state supplies to unregistered persons, per POS: B2CL + B2CS `INTER` rows (net), taxable + IGST. Composition and UIN columns zero. | Same source as GSTR-1. |
| D3 | **4 ITC** (Q-GST-15 A, Circular 170/02/2022): **4A(1)** imports of goods 0 (not modelled, Q-PUR-20 A); **4A(2)** import of services = eligible RCM credit on lines whose supplier state is `96`; **4A(3)** other inward RCM = eligible RCM credit on the other RCM lines; **4A(4)** ISD 0; **4A(5)** all other ITC = `getItcForPeriod` claimable **plus** the tax on ineligible and reversal lines of the same documents (matched documents under `matched_2b`, documents of the period under `books`); **4B(1)** = that ineligible + reversal tax; **4B(2)** 0; **4C** = 4A − 4B; **4D(1)** 0; **4D(2)** = credit on documents past the ITC deadline (T-1906 D9), information only. Debit notes reduce 4A(5). Deferred credit (`books_only` under `matched_2b`) is listed under a "Not claimed this period" panel, not in 4. | CBIC presentation; net credit equals what is safe to claim. |
| D4 | **5** inward exempt/nil/non-GST: 0 % lines of posted bills and expenses dated in the period by effective category (T-1901 D4) — "Exempt and nil-rated" vs "Non-GST", inter/intra from the document's `tax_regime`. Lines with **no tax rate** are excluded (Q-GST-13 A). **5.1** interest and late fee: zeros with a note "Enter on the portal if applicable" (not computed in v1). | Not guessing interest; nil/exempt from classification. |
| D5 | **6.1 payment and set-off** (`setoff.ts`, pure, shared so the web can explain it): liability per head: *other than RCM* = 3.1(a)+(b) tax; *RCM* = 3.1(d) tax (always cash). Credit = 4C per head. Utilisation (rule 88A): IGST credit first against IGST liability; the remaining IGST credit goes first to the head (CGST or SGST) whose own credit is short, then CGST, then SGST; then CGST credit against CGST then IGST; SGST credit against SGST then IGST; cess only against cess; never CGST↔SGST. Output: a matrix `{ from: head, to: head, amount }[]`, `cashPayable` per head (incl. all RCM), `creditCarriedForward` per head. Shown as **suggested**; the accountant may change it on the portal. | The law's order, deterministic, minimal cash in the common cases. |
| D6 | **Books check** (`gst.books-check.ts`): for the period, credit minus debit movement of the Output CGST/SGST/IGST/Cess ledgers (ledgers found with a new read-only `accountingService.peekLedgerDefaults(ctx, keys) → Record<key, LedgerDefaultRef | null>` that reads the existing mapping and never provisions; a key with no ledger yet counts as zero movement) vs 3.1(a)+(b) tax; debit movement of Input ledgers vs 4A(5) eligible books ITC; RCM payable ledgers vs 3.1(d). Differences shown per head with likely reasons (late credit notes, manual journals to tax ledgers, documents posted after a snapshot). Information only. | Catches journals posted straight to tax ledgers. |
| D7 | **Exports**: `GET /gst/gstr3b/export?format=xlsx&confirmed=true` (`gst.export`) → workbook: cover (company, GSTIN, period, basis, rules used), one sheet per table (3.1, 3.2, 4, 5, 6.1 incl. utilisation), "Not claimed this period", books check; `GET /gst/gstr3b/print` (`gst.print`) → branded PDF of the same in the portal's table layout (A4 portrait, reusing the report PDF template's header/footer and brand tokens server-side). No 3B JSON in v1 (3B is entered on the portal; Q-GST-22 note). Audit `GST_RETURN_EXPORTED` / `GST_RETURN_PRINTED` with `{ returnType: 'gstr3b', period, format }`. | What accountants hand to whoever keys it into the portal. |
| D8 | **Computed per request** like T-1902 D9: `buildGstr3bWorking(ctx, period)` reused by T-1908 and T-1909. | One truth. |

## Scope: in

1. Compute, service, controller, routes; export and PDF; books check.
2. Shared `gstr3b.ts`: `heads = { igst, cgst, sgst, cess }` (decimal strings), `gstr3bView = { period, range, company, basis: 'matched_2b'|'books', basisFallback: boolean, t31: { a: { taxable, ...heads }, b: { taxable, igst, cess }, c: { taxable }, d: { taxable, ...heads }, e: { taxable } }, t311: zeros, t32: { placeOfSupply, taxable, igst }[], t4: { a1, a2, a3, a4, a5, b1, b2, c, d1, d2 } (each heads), t5: { exemptNil: { inter, intra }, nonGst: { inter, intra } }, t51: { interest: heads, lateFee: { cgst, sgst } }, t61: { liability: { other: heads, rcm: heads }, credit: heads, utilisation: { from, to, amount }[], cashPayable: { other: heads, rcm: heads, total: string }, creditCarriedForward: heads }, notClaimed: { documentCount, heads, reason: 'not_in_2b'|'past_deadline' }[], booksCheck: { line: 'output'|'input'|'rcm', head, working, ledgers, difference }[], checks: readinessCheckSummary[], generatedAt }`; `setoff.ts`: `computeSetOff(liability, credit) → { utilisation, cashPayable, creditCarriedForward }`.
3. Endpoints #1–#3. Error reasons: none new beyond T-1901–T-1903's (reuse `GST_EXPORT_NOT_CONFIRMED`, `GST_EXPORT_FORMAT_UNKNOWN`); audit action `GST_RETURN_PRINTED`.
4. `DECISIONS.md` `## T-1907`; `docs/big-decisions.md` Q-GST-15.

## Scope: out

Interest and late-fee computation. GSTR-3B offline JSON. Electronic ledger balances (portal data). Set-off journal and payment voucher (T-1909). Filing (X1).

## Data changes

None.

## Endpoints (under `/api/v1`, `X-Company-Id` required)

| # | Method, path | Declared key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /gst/gstr3b` | `gst.view` | `?period` | 200 `gstr3bView` | 403; 409 `GST_COMPANY_NOT_REGISTERED`; 422 `GST_PERIOD_INVALID` |
| 2 | `GET /gst/gstr3b/export` | `gst.export` | `?period&format=xlsx&confirmed=true` | 200 xlsx `GSTR3B_<GSTIN>_<period>.xlsx` | 403; 409; 422 `GST_EXPORT_NOT_CONFIRMED`, `GST_EXPORT_FORMAT_UNKNOWN` |
| 3 | `GET /gst/gstr3b/print` | `gst.print` | `?period` | 200 `application/pdf` (inline) | 403; 409; 422 |

## Permission keys

| Key | Scope | Used by |
|---|---|---|
| `gst.view` | company | #1 |
| `gst.export` | company | #2 |
| `gst.print` | company | #3 |

No key added, no grant changed.

## Acceptance criteria

1. With the T-1902 and T-1906 seeds, `GET /gst/gstr3b?period=2026-09` (basis `matched_2b`, 2B uploaded): 3.1(a) tax equals GSTR-1 taxable-section tax minus CDNR tax (figures in the build note); 3.1(b) equals the export; 3.1(c) carries the 0 % line; 3.1(d) equals the RCM bill's RCM tax; 3.2 lists the inter-state B2C POS.
2. 4A(3) equals the RCM line's eligible credit; 4A(5) equals T-1906 `claimable` plus the ineligible line's tax; 4B(1) equals that ineligible tax; 4C = 4A − 4B per head; the Apex expense (not in 2B) appears under "Not claimed this period".
3. 6.1: with IGST credit larger than IGST liability, the utilisation matrix shows IGST→CGST/SGST before any CGST/SGST credit is used; no CGST→SGST entry; RCM appears only in cash; `cashPayable.total` = sum of heads.
4. Switching `itc_basis` to `books` changes 4A(5) to eligible ITC of September documents and empties "Not claimed" (except past-deadline ones).
5. Books check: posting a manual journal Dr Output CGST ₹100 / Cr Bank in September shows an `output` CGST difference of 100.00.
6. #2 downloads the workbook with every table sheet; without `confirmed=true` → 422; #3 returns a branded PDF (brand name from the brand JSON, no hard-coded colours in the template); both write audit rows.
7. `demo-auditor` → 200 on #1–#3; `demo-sales-user` → 403; Demo Company D → 409.
8. lint, typecheck, build, `i18n:check` pass; `DECISIONS.md` `## T-1907`; `docs/big-decisions.md` Q-GST-15 `built-on-recommendation`.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl on your own scratch stack for AC 1–7 (open the PDF and workbook once); stop only your own processes by PID. `test-engineer` later: 3.1/3.2 derivation from a fixed GSTR-1 working, Table 4 under both bases, the set-off algorithm table (all head combinations, cess isolation, RCM in cash), books-check differences.
