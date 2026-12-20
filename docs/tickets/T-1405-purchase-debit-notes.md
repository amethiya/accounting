# T-1405: Debit notes (purchase returns and value adjustments): API, posting with ITC and RCM reversal, stock out, review adapter

**Module:** M6 Purchase · **Build step:** 14
**Depends on:** T-1403 merged (factory, composition); T-1402 (`buildPurchaseVoucher(…, 'return')`, `purchase.links.ts`, posted bills); **T-1305 merged** (`packages/shared/src/gst/credit.ts`, `computeCreditLine`, reused unchanged).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `purchase.debit-notes.service.ts`, `purchase.debit-notes.routes.ts`, `purchase.debit-notes.review.ts`, `db/seeds/seed-purchase-debit-notes.ts`; one line in `packages/shared/src/settings/registry.ts`; `review`/`enums` labels.
**Runs in parallel with:** T-1404, T-1406. **Followed by:** T-1407 (PDF), T-1414 (web).
**PO defaults this ticket builds on:** Q-REV-01 A (debit notes are posting documents), Q-REV-03 A, Q-ACC-05 A, Q-INV-05 A, Q-INV-07 A; M5 precedent Q-SAL-10 A, Q-SAL-11 A; M6: **Q-PUR-10 A, Q-PUR-11 A, Q-PUR-13 A, Q-PUR-18 A, Q-PUR-26 A**.

> **Tests are paused.** Verification is lint, typecheck, build, and the live checks listed below.

## Goal

From a posted bill, one click starts a debit note: a **purchase return** (goods go back to the supplier, stock goes out) or a **value adjustment** (the supplier allowed a discount or corrected a price). The debit note copies the bill's tax treatment, line by line including ITC and RCM, can never exceed what is left on the bill, posts the reverse of the purchase through the single posting path, and goes through review like a bill.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Always against one posted bill** (`original_bill_id`), same supplier (`PURCHASE_DEBIT_NOTE_BILL_INVALID`); date ≥ the bill's `date` (`PURCHASE_DEBIT_NOTE_DATE_BEFORE_BILL`). Supplier, POS, `tax_regime`, `prices_include_tax`, `purchase_ledger_id`, `round_off_enabled` and the supplier and recipient snapshots are **copied from the bill and locked** (the body cannot set them, `.strict()`). Series `purchase.debit_note`. No statutory time-limit check (**Q-PUR-26 A**, as Q-SAL-10 A; M12 flags from data). | Tax treatment of the original supply. |
| D2 | **Two kinds (Q-PUR-11 A).** `return`: quantity lines, each referencing a bill line (`sourceLineId`), same item (`PURCHASE_DEBIT_NOTE_LINE_MISMATCH`), quantity ≤ remaining returnable. `adjustment`: value lines (`lineKind: 'value'`) referencing a bill line, taxable `amount` > 0 ≤ remaining debitable taxable. Remaining checked at save (warning), submit and post (blocking `PURCHASE_DEBIT_NOTE_EXCEEDS_BILL { lineNo, remaining }`), locking the bill `FOR UPDATE`. **Each debit-note line inherits its bill line's `reverse_charge`, `itc_eligibility`, tax rate and applied rates**; the body cannot change them. | Reversal must mirror what was claimed. |
| D3 | **Amounts:** per-line taxable and tax from `computeCreditLine` (T-1305 D3; the final return takes "bill line minus already debited", so debits sum exactly to the bill). Then `summarizePurchaseLines` (T-1401) splits each line into `itc_amount`, `cost_tax_amount`, payable tax and totals, with round-off per the bill's `round_off_enabled`. "Remaining taxable" counts every live debit note; "remaining quantity" counts live returns only. | No paisa drift; one arithmetic. |
| D4 | **Prefill** `POST /purchase/bills/:id/debit-note { kind }` (`purchase.create`): `return` → every goods and service line with remaining quantity > 0 at full remaining, godown = the bill line's godown (or default); `adjustment` → no lines. `reason` (1–500) required at submit and post. | One click, then edit. |
| D5 | **Numbering on submit** (**Q-PUR-18 A**): the debit note is handed to the supplier with the goods, so the factory registration uses `numbering: 'on_submit'` (number allocated on submit; on direct post when not yet numbered). | Q-REV-03 A reasoning. |
| D6 | **Posting** (direct: `purchase.approve` + `assertDirectPostAllowed(ctx, 'debit_note')`; or review approval): T-1402 D5 sequence with voucher type `debit_note`, `buildPurchaseVoucher(doc, 'return')`: **Dr** supplier `grand_total`; **Cr** the bill's purchase ledger `taxable_total + cost_tax_total` (**Q-PUR-10 A**: net purchases, no separate returns ledger); **Cr** Input CGST/SGST/IGST/Cess = ITC reversed; **Dr** RCM Payable = RCM tax reversed; round-off opposite to a bill. Source `{ module: 'purchase', type: 'debit_note', id }`; `registerVoucherSource('debit_note', …)`; `reference` = the bill's supplier bill number. **Stock:** for `return` notes with `inventory` on, one `purchase_return_out` per goods line from the line godown, `unit_cost NULL` (valued by the engine at the current cost, **Q-PUR-13 A**); `registerStockSource('debit_note', …)`; `STOCK_GOES_NEGATIVE` is a warning. Adjustments move no stock. | Single posting path. |
| D7 | **Void** (`purchase.delete`, `assertPostedChangeAllowed`, reason, period open) → voucher voided (`viaSourceModule: 'purchase'`), movements voided, `markVoided`. Posted debit notes are not editable (Q-PUR-09 A by analogy). A bill with live debit notes cannot be voided (T-1402 D8). | §9.10. |
| D8 | **Review adapter** via the T-1403 factory for `debit_note` (`on_submit`, `onApproved` = post, `toVoucher` = the return voucher, `onDiscarded` → `voided` if numbered, else `discarded`). Snapshot adds `originalBill` (ref: id + number + supplier bill number), `kind` (enum), `reason`; line columns as T-1403 D4 plus `billLine` ("#n"). Registry `debit_note` → `available: true` (`posts: true`). | Q-REV-01 A. |
| D9 | **Bill detail additions:** `links.targets` lists debit notes; each bill line exposes `returnedQuantity` and `debitedTaxable` (declared nullable in T-1401). | Remaining visible on the bill. |

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

Shapes (T-1401): `debitNoteLineInput = { sourceLineId, quantity? (return), amount? (adjustment), description?, godownId? }`; `debitNoteBody = { date, kind, reason?, notes?, lines: debitNoteLineInput[1..500] }` (`.strict()`); detail = `purchaseDocumentDetail` + `originalBill: { id, number, supplierBillNumber, date }`, `kind`, `reason`.

| # | Method, path | Key (+ rule) | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /purchase/debit-notes` | `purchase.view` | `?status&reviewState&kind&supplierId&billId&from&to&search&page&pageSize&sort&order` | 200 `Paginated<purchaseDocumentSummary>` | 400 |
| 2 | `GET /purchase/debit-notes/:id` | `purchase.view` | — | 200 detail | 404 |
| 3 | `POST /purchase/bills/:id/debit-note` | `purchase.create` | `{ kind }` | 201 `{ document, warnings }` | 404; 422 `PURCHASE_DEBIT_NOTE_BILL_INVALID` |
| 4 | `PUT /purchase/debit-notes/:id` | `purchase.edit` | `debitNoteBody & { expectedVersion }` | 200 | 422 `PURCHASE_DEBIT_NOTE_LINE_MISMATCH`, `PURCHASE_DEBIT_NOTE_DATE_BEFORE_BILL`, `PURCHASE_GODOWN_INVALID`; 409 state / version; review locks |
| 5 | `POST /purchase/debit-notes/:id/post` | `purchase.approve` + gate | `{ expectedVersion, confirmed: true }` | 200 `{ document, warnings }` | 422 `PURCHASE_DEBIT_NOTE_EXCEEDS_BILL`, `PURCHASE_TOTAL_ZERO`; 409 `ACCOUNTING_PERIOD_LOCKED`, `REVIEW_USE_REVIEW_ACTION`; 403 `REVIEW_SUBMISSION_REQUIRED`; 400 `REVIEW_NOT_CONFIRMED` |
| 6 | `POST /purchase/debit-notes/:id/discard` | `purchase.edit`; unnumbered | `{ expectedVersion }` | 200 | 409 |
| 7 | `POST /purchase/debit-notes/:id/void` | `purchase.delete` + gate | `{ expectedVersion, reason }` | 200 `{ document, warnings }` | 409 state / version, `ACCOUNTING_PERIOD_LOCKED`; 403 `REVIEW_PRACTICE_CONTROLLED` |

No free-standing `POST /purchase/debit-notes`. Review endpoints accept `debit_note`.

## Permission keys

`purchase.view`, `purchase.create` (#3, submit), `purchase.edit` (#4, #6), `purchase.approve` (#5, review approve), `purchase.delete` (#7, cancel numbered), company scope, admitting assignment. **No key added.**

## Scope: in

Everything under *Files*; `enums:debitNoteKind.*`, `review.debit_note.*` labels (en and hi, both portals). **Seed** (Company A): one posted return debit note against the seeded intra-state bill (2 units back to the supplier), one adjustment note submitted by `demo-data-entry-operator` awaiting the firm.

## Scope: out

Debit notes not linked to a bill. Supplier refunds (M8). Time-limit checks (Q-PUR-26 A). Supplier-issued credit notes received (recorded as an adjustment debit note in v1; a separate document type is not built). Web (T-1414). PDF (T-1407).

## Acceptance criteria

1. From the P1-style posted bill: `POST …/debit-note { kind: 'return' }` → draft with every line at full remaining, supplier, POS, ledger and flags copied; `PUT` trying to set `placeOfSupply` or `itcEligibility` → 400.
2. Return 4 of 10 units of line (a) (eligible): taxable 1800.00, CGST 162.00, SGST 162.00; post (owner, policy `none`) → `DN/<fy>/…`, voucher Dr supplier 2124.00, Cr Purchase 1800.00, Cr Input CGST 162.00, Cr Input SGST 162.00; one `purchase_return_out` of 4; quantity on hand −4.
3. Return the remaining 6 → taxable 2700.00 (= 4500.00 − 1800.00 exactly); a further return → 422 `PURCHASE_DEBIT_NOTE_EXCEEDS_BILL { remaining: "0" }`.
4. An adjustment of 500.00 on the RCM line (c) → CGST 45.00, SGST 45.00, voucher Dr supplier 500.00, Cr Purchase 500.00, Cr Input CGST/SGST 45.00 each, Dr RCM CGST/SGST Payable 45.00 each; no movement. An adjustment on the ineligible line (b) of 1000.00 → Cr Purchase 1180.00 (taxable + cost tax), no Input lines.
5. `demo-data-entry-operator` submits an adjustment note → number on submit, routed to the firm; `demo-ca-manager` approves → posted, voucher number = debit-note number.
6. Voiding the bill while a debit note is live → 409 `PURCHASE_DOCUMENT_HAS_DEPENDENTS { documentType: 'debit_note' }`; voiding the debit note restores remaining and reverses the stock.
7. A debit note dated before its bill → 422.
8. The bill detail shows `returnedQuantity`/`debitedTaxable` per line and the debit notes under `links.targets`.
9. lint, typecheck, build, `i18n:check` pass; seed idempotent; trial balance balanced after AC 2–6.

## Verification (tests paused)

curl script `scripts/dev/purchase-debit-notes.sh` on a scratch stack for AC 1–8; `psql` for vouchers, movements and the trial balance. `test-engineer` later: exactness (Σ debits ≤ bill, equality on final return), ITC/RCM reversal per flag, void, adapter contract.
