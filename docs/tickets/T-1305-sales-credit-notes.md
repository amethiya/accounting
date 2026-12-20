# T-1305: Credit notes (sales returns and value adjustments): API, posting, stock back in, review adapter

**Module:** M5 Sales · **Build step:** 13
**Depends on:** T-1303 merged (factory, composition); T-1302 (`buildSalesVoucher(…, 'return')`, `sales.links.ts`, posted invoices).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `sales.credit-notes.service.ts`, `sales.credit-notes.routes.ts`, `sales.credit-notes.review.ts`, `packages/shared/src/gst/credit.ts` (the credit-line helper), `db/seeds/seed-sales-credit-notes.ts`; one line in `packages/shared/src/settings/registry.ts`; `review`/`enums` labels.
**Runs in parallel with:** T-1304. **Followed by:** T-1313 (web).
**PO defaults this ticket builds on:** Q-REV-01 A (credit notes are posting documents, reviewed by the engaged firm), Q-REV-03 A (numbered on submit), Q-ACC-05 A, Q-INV-05 A, Q-INV-07 A; M5: **Q-SAL-08 A, Q-SAL-10 A, Q-SAL-11 A, Q-SAL-12 A**.

> **Tests are paused.** Verification is lint, typecheck, build, and the live checks listed below.

## Goal

From a posted invoice, one click starts a credit note: either a **sales return** (the customer sends goods back, so stock comes back in) or a **value adjustment** (a post-sale discount or price correction, with no goods). The credit note copies the invoice's tax treatment, can never credit more than the invoice left to credit, posts the reverse of the sale through the single posting path, and goes through review like an invoice.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Always against one posted invoice** (`original_invoice_id`). The invoice must be `posted` and belong to the same customer (`SALES_CREDIT_NOTE_INVOICE_INVALID`). Credit-note date ≥ invoice date (`SALES_CREDIT_NOTE_DATE_BEFORE_INVOICE`). Customer, place of supply, `tax_regime`, `prices_include_tax`, `sales_ledger_id` and the supplier snapshot are **copied from the invoice and locked**; the body cannot set them. Series `sales.credit_note`. No statutory time-limit check in v1 (**Q-SAL-10 A**; the window is a notification-driven rule, so M12 GST working flags it from data). | GST credit notes reference the original supply (Section 34) and must carry its tax treatment. |
| D2 | **Two kinds (Q-SAL-11 A).** `return`: quantity lines, each referencing an invoice line (`sourceLineId`), same item and tax rate (`SALES_CREDIT_NOTE_LINE_MISMATCH`), quantity ≤ remaining returnable quantity. `adjustment`: value lines (`lineKind: 'value'`), each referencing an invoice line, with a taxable `amount` > 0 ≤ remaining creditable taxable value. Both check remaining at save (warning), submit and post (blocking `SALES_CREDIT_NOTE_EXCEEDS_INVOICE { lineNo, remaining }`), locking the invoice `FOR UPDATE`. A credit note never uses quotation, order or challan links. | Covers "1-click sales return" (PRD §4.3) and the common price-difference note, without inventing other kinds. |
| D3 | **Exact amounts, no paisa drift** (`computeCreditLine` in `@books/shared/gst/credit.ts`, pure, decimal.js). For a return line of quantity *q* against invoice line *L* (quantity *Q*): `taxable = round2(L.taxable × q / Q)`; when *q* equals the **whole remaining** quantity, `taxable = L.taxable − Σ taxable already credited on L` instead. Each tax component is computed the same way: proportionally, or "invoice tax minus already credited" for the final return. Display fields: `rate = L.rate`, `gross = round2(q × L.rate)`, `discount = max(gross − taxable, 0)` for exclusive pricing (0 for inclusive). For an adjustment line, the taxes are computed from `amount` at *L*'s rates with the T-1301 rules (`kind: 'value'`). Totals and round-off as T-1301 step 5–6 (company toggle). "Remaining taxable" on *L* counts every live credit note (both kinds); "remaining quantity" counts live returns only. | Credits on an invoice can sum to exactly the invoice, never a paisa more. |
| D4 | **Prefill:** `POST /sales/invoices/:id/credit-note { kind }` (`sales.create`) creates a draft: `return` → every goods and service line with remaining quantity > 0, at full remaining quantity, godown = the invoice line's godown (or the default godown; for a challan-linked invoice line, the challan line's godown); `adjustment` → no lines (the user picks invoice lines and amounts). `reason` (1–500) is required at submit and post, optional on draft. | One click, then edit. |
| D5 | **Posting** (direct: `sales.approve` + `assertDirectPostAllowed(ctx, 'credit_note')`; or review approval): T-1302 D5 sequence with series `sales.credit_note`, voucher type `credit_note`, `buildSalesVoucher(doc, 'return')`: Dr the invoice's sales ledger (`taxable_total`, **Q-SAL-08 A**: net sales, no separate returns ledger), Dr Output CGST/SGST/IGST/Cess, Cr customer `grand_total`, round-off on the opposite side to a sale. Source `{ module: 'sales', type: 'credit_note', id }`; `registerVoucherSource('credit_note', …)`. **Stock:** for `return` notes with `inventory` on, one `sales_return_in` per goods line into the line godown, `unit_cost NULL` (valued at the current unit cost on that date, **Q-SAL-12 A**); `registerStockSource('credit_note', …)`. Adjustments move no stock. | Single posting path; Q-INV-07 A periodic. |
| D6 | **Void** (`sales.delete`, `assertPostedChangeAllowed`, reason, period open) → voucher voided (`viaSourceModule: 'sales'`), movements voided, `markVoided`. A posted credit note is not editable (Q-SAL-09 A by analogy). An invoice with live credit notes cannot be voided (T-1302 D8). | §9.10. |
| D7 | **Review adapter** through the T-1303 factory for `credit_note` (`numbering: 'on_submit'`, `onApproved` = post, `toVoucher` = the return voucher, `onDiscarded` → voided if numbered). Snapshot adds `originalInvoice` (ref: id + number), `kind` (enum) and `reason`; line columns as T-1303 D4 plus `invoiceLine` (text "#n"). Summary `amount` = `grand_total`, `counterpartyName` = customer. Registry: `credit_note` → `available: true` (`posts: true`). | Q-REV-01 A lists credit notes. |
| D8 | **Invoice detail additions:** `links.targets` lists credit notes; each invoice line exposes `creditedQuantity` and `creditedTaxable` (from live credit notes) so the web can show what remains. Implemented in `sales.links.ts` callers here, without changing T-1302's shapes beyond these two nullable line fields (declared in T-1301's contract). | |

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

Shapes (T-1301): `creditNoteLineInput = { sourceLineId, quantity? (return), amount? (adjustment), description?, godownId? }`; `creditNoteBody = { date, kind, reason?, notes?, lines: creditNoteLineInput[1..500] }`; details are `salesDocumentDetail` plus `originalInvoice: { id, number, date }`, `kind`, `reason`.

| # | Method, path | Key (+ rule) | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /sales/credit-notes` | `sales.view` | `?status&reviewState&kind&customerId&invoiceId&from&to&search&page&pageSize&sort&order` | 200 `Paginated<salesDocumentSummary>` | 400 |
| 2 | `GET /sales/credit-notes/:id` | `sales.view` | — | 200 detail | 404 |
| 3 | `POST /sales/invoices/:id/credit-note` | `sales.create` | `{ kind }` | 201 `{ document, warnings }` | 404; 422 `SALES_CREDIT_NOTE_INVOICE_INVALID` |
| 4 | `PUT /sales/credit-notes/:id` | `sales.edit` | `creditNoteBody & { expectedVersion }` | 200 | 422 `SALES_CREDIT_NOTE_LINE_MISMATCH`, `SALES_CREDIT_NOTE_DATE_BEFORE_INVOICE`, `SALES_GODOWN_INVALID`; 409 state / version; review locks |
| 5 | `POST /sales/credit-notes/:id/post` | `sales.approve` + gate | `{ expectedVersion, confirmed: true }` | 200 `{ document, warnings }` | 422 `SALES_CREDIT_NOTE_EXCEEDS_INVOICE`, `SALES_TOTAL_ZERO`; 409 `ACCOUNTING_PERIOD_LOCKED`, `SALES_COMPANY_GSTIN_REQUIRED`, `REVIEW_USE_REVIEW_ACTION`; 403 `REVIEW_SUBMISSION_REQUIRED`; 400 `REVIEW_NOT_CONFIRMED` |
| 6 | `POST /sales/credit-notes/:id/discard` | `sales.edit`; unnumbered | `{ expectedVersion }` | 200 | 409 |
| 7 | `POST /sales/credit-notes/:id/void` | `sales.delete` + gate | `{ expectedVersion, reason }` | 200 `{ document, warnings }` | 409 state / version, `ACCOUNTING_PERIOD_LOCKED`; 403 `REVIEW_PRACTICE_CONTROLLED` |

There is no free-standing `POST /sales/credit-notes`: every credit note starts from an invoice (#3). Review endpoints accept `credit_note`.

## Permission keys

`sales.view`, `sales.create` (#3, submit), `sales.edit` (#4, #6), `sales.approve` (#5, review approve), `sales.delete` (#7, cancel numbered), company scope, admitting assignment. **No key added.**

## Scope: in

Everything under *Files*; `enums:creditNoteKind.*`, `review.credit_note.*` labels (en and hi, both portals). **Seed** (Company A): one posted return credit note against the seeded inter-state invoice (one unit back into stock), one adjustment note submitted by `demo-sales-user` awaiting the firm.

## Scope: out

Sales debit notes or supplementary invoices (**Q-SAL-15 A**). Credit notes not linked to an invoice. Refund payments (M8). Time-limit checks (Q-SAL-10 A). Web (T-1313). PDF (T-1307 renders the type).

## Acceptance criteria

1. From the seeded posted E1-style invoice: `POST …/credit-note { kind: 'return' }` → draft with every line at full remaining quantity, customer, POS and ledger copied; trying to change `placeOfSupply` through `PUT` → 400 (unknown field, `.strict()`).
2. Return 1 of 3 units of line (a): taxable `1125.00`, CGST `101.25`, SGST `101.25`; post (Business Owner, policy `none`) → number `CN/<fy>/…`, voucher Dr Sales 1125.00, Dr Output CGST 101.25, Dr Output SGST 101.25, Cr customer, round-off as computed; one `sales_return_in` movement; quantity on hand +1.
3. Return the remaining 2 units → taxable `2250.00` (= 3375.00 − 1125.00 exactly), tax = invoice tax − credited tax; a third return of 1 unit → 422 `SALES_CREDIT_NOTE_EXCEEDS_INVOICE { remaining: "0" }`.
4. An adjustment of 100.00 on line (b) → IGST/CGST/SGST per the invoice's regime, no movement; an adjustment above remaining taxable → 422.
5. `demo-sales-user` submits an adjustment note → number on submit, routed to the firm; `demo-ca-manager` approves → posted, voucher number = credit-note number.
6. Voiding the invoice while a credit note is live → 409 `SALES_DOCUMENT_HAS_DEPENDENTS { documentType: 'credit_note' }`; voiding the credit note restores the invoice's remaining quantities and reverses the stock.
7. A credit note dated before its invoice → 422 `SALES_CREDIT_NOTE_DATE_BEFORE_INVOICE`.
8. The invoice detail shows `creditedQuantity` / `creditedTaxable` per line and the credit notes under `links.targets`.
9. lint, typecheck, build and `i18n:check` pass; seed idempotent; trial balance balanced after AC 2–6.

## Verification (tests paused)

curl script `scripts/dev/sales-credit-notes.sh` on a scratch stack for AC 1–8; `psql` for vouchers, movements and the trial balance. `test-engineer` later: `computeCreditLine` exactness properties (Σ credits ≤ invoice, equality on the final return), posting and void, remaining under concurrency, adapter contract.
