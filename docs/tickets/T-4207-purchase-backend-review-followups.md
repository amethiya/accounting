# T-4207: Purchase backend fixes from the M6 review (order expected date in lists, dependents named, duplicate-bill message)

**Module:** FOLLOWUP · **Build step:** 42 · **Portal:** API (`Backend/api/src/modules/purchase`, `packages/shared/src/purchase`)
**Depends on:** T-4204 (same module; T-4204 edits the debit-note service and the purchase shared contracts).
**Owner:** `backend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4216 (web purchase fixes).
**Source:** non-blocking reviewer findings, `docs/progress-history.md` "2026-10-24 — Step 14".

> **Tests are paused.** Verification is lint, typecheck, build and a live check.

## Goal

Three purchase API gaps the web had to work around: the purchase-order list cannot show the expected delivery date because the list summary does not carry it; the "has dependent documents" error gives only a count where the user needs the bill numbers; and the duplicate-supplier-bill message puts the internal bill number where the supplier's bill number should be.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **`expectedDate` on summaries.** Add `expectedDate: z.string().nullable()` to `purchaseDocumentSummary` (null for bills and debit notes) and select it in the list repository. Sorting by `expectedDate` already exists in the query schema. | T-1413 D2 column. |
| D2 | **Dependents named.** `PURCHASE_DOCUMENT_HAS_DEPENDENTS` params add `numbers: string` (first 5 dependents' numbers joined with ", " because wire params are scalar only, drafts shown as "Draft") and `more: number` (count beyond 5). Same for `SALES_DOCUMENT_HAS_DEPENDENTS` if the code path is shared; if not shared, purchase only. Catalog message unchanged (count) so old clients still read well. | T-1413 finding: users need to know which bills block the change. |
| D3 | **Duplicate supplier bill.** `PURCHASE_SUPPLIER_BILL_DUPLICATE` params: `supplierBillNumber` = the supplier's bill number, `number` = our bill number (or null for a draft), `billId`. Fix the message template to use them in the right slots ("Bill {{supplierBillNumber}} from this supplier is already recorded as {{number}}."). | T-1411 finding. |
| D4 | **Billed quantity counts drafts — kept** (T-1413 question). Draft bills reserve order quantity so two drafts cannot over-bill one order (T-1404's design). Add `billedPosted` (string, posted bills only) next to the existing billed figure on order lines in the order detail response, so the web can show "Billed 6 (2 in draft)". | Keeps over-billing protection; answers the reviewer's "confirm intended" with data instead of a rule change. |

## Scope: in

D1–D4. `DECISIONS.md` lines under `## T-4207`.

## Scope: out

Web (T-4216). Any change to how order quantities are reserved.

## Data changes

None.

## Endpoints

| Method | Path | Change |
|---|---|---|
| GET | `/api/v1/purchase/orders` (and the shared purchase list endpoints) | Rows carry `expectedDate`. |
| GET | `/api/v1/purchase/orders/:id` | Lines carry `billedPosted`. |
| any write refusing with `PURCHASE_DOCUMENT_HAS_DEPENDENTS` | — | params `numbers`, `more`. |
| POST/PUT bills | — | `PURCHASE_SUPPLIER_BILL_DUPLICATE` params fixed. |

## Permission keys

Unchanged (`purchase.view`, `purchase.create`, `purchase.edit`).

## Acceptance criteria

1. `GET /purchase/orders` rows include `expectedDate` as entered; sorting by it works.
2. Voiding/editing an order with two dependent bills returns 409 with `numbers` listing both (drafts as "Draft").
3. Entering a supplier bill number already used for the same supplier returns the message with the supplier's number and our bill number in the right places.
4. An order of 8 with a posted bill for 4 and a draft bill for 2 shows billed 6 and `billedPosted` 4.
5. lint, typecheck, build pass.

## Verification (tests paused)

lint, typecheck, build; AC 1–4 over HTTP on your own scratch stack. Stop your processes by PID. Log build-start / build-done.
