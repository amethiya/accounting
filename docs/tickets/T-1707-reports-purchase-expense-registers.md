# T-1707: Purchase and expense registers: purchase register, purchase returns register, item-wise purchases, supplier-wise summary, expense register and expense category summary

**Module:** M9 Core reports · **Build step:** 17
**Depends on:** **T-1706 merged** (`registers.ts`, register conventions D1/D7). M6 built: T-1402 (posted bills: ITC, RCM columns), T-1405 (debit notes with `original_bill_id`). M7 built: T-1503 (posted expenses, categories, payment mode `paid|payable`).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `modules/purchase/purchase.reports.service.ts` + `purchase.reports.repository.ts` (new); `modules/expenses/expenses.reports.service.ts` + `expenses.reports.repository.ts` (new); `modules/reports/reports.purchase.definitions.ts`, `reports.expenses.definitions.ts` (+ imports in `reports.registry.ts`); `reports.routes.ts` (six GET routes); `packages/shared/src/reports/registers.ts` (additive: purchase and expense schemas); server i18n `reports` (additive).
**Followed by:** T-1710 (payables reads touch the same purchase/expense service folders), T-1723 (web).
**PO defaults this ticket builds on:** T-1706 D1 (posted only; voided flagged and excluded from totals), D7 (paging, SQL totals, 366-day cap), D8 (owning module's service); Q-EXP-01 (big, built on its default; registers read expense documents, not their voucher type, so they do not depend on it).

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks listed below.

## Goal

The purchase half of PRD §5 "Sales / Purchase" and the expense lists of "Tax-filing support / Management" (expense category summary, expense analysis), as exact, exportable registers.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Purchase register row**: `{ id, number (internal), date, supplierId, supplierName, supplierGstin, supplierBillNumber, supplierBillDate, taxRegime, reverseCharge (any line RCM), taxable, cgst, sgst, igst, cess, rcmTax, itc, costTax, roundOff, total, status, voucherId }`; `groupBy=none|month|supplier`. | ITC/RCM columns already stored (T-1401); accountants reconcile on them. |
| D2 | **Purchase returns register** = posted debit notes (`kind` filter `return|adjustment`): `{ id, number, date, supplierId, supplierName, supplierGstin, kind, originalBillId, originalBillNumber, reason, taxable, cgst, sgst, igst, cess, itcReversed? (as stored), total, status }`. | Mirrors T-1706 D3. |
| D3 | **Item-wise purchases**: per item `{ itemId, itemName, hsnCode, unit, purchaseQty, purchaseTaxable, returnQty, returnTaxable, netQty, netTaxable, tax, billCount, averageRate (netTaxable / netQty, 4 dp, null when netQty = 0) }`. | Average purchase rate is a fact from the documents, not a costing rule. |
| D4 | **Supplier summary**: `{ supplierId, name, gstin, billCount, taxable, tax, itc, total, returnsTotal, netTotal }`. | PRD "Customer/supplier-wise summary". |
| D5 | **Expense register row**: `{ id, number, date, paymentMode, supplierId?, vendorName (master name or typed vendor or null), vendorGstin, vendorBillNumber, categories: string[] (distinct line categories, max 3 + count), taxable, cgst, sgst, igst, cess, rcmTax, itc, total, status, voucherId }`; filters `categoryId`, `paymentMode`, `supplierId`; `groupBy=none|month|category` (by category, a multi-category expense contributes each line's amount to its category). | PRD expense lists; per-line categories (T-1501). |
| D6 | **Expense category summary**: per category `{ categoryId, name, ledgerName, expenseCount, taxable, tax, itc, total }` + optional `columns=monthly` (one total column per month in range, ≤ 12) for "Expense analysis". | Analytics-ready, one read. |

## Scope: in

1. Shared schemas for D1–D6 (extending `registerRangeQuery`).
2. Purchase and expenses service + repository functions (`purchaseRegister`, `purchaseReturnsRegister`, `itemWisePurchases`, `supplierSummary`; `expenseRegister`, `expenseCategorySummary`), company-filtered.
3. Six definitions with `run` + `toTable`; routes `GET /reports/purchase-register`, `/reports/purchase-returns-register`, `/reports/item-wise-purchases`, `/reports/supplier-summary`, `/reports/expense-register`, `/reports/expense-category-summary`.

## Scope: out

GSTR-2B match, ITC working (M12). TDS (M13). Interest/charges summary and ITR-support Excel (M47). Purchase-order register (not in PRD §5).

## Data changes

None.

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

| # | Method, path | Declared key | 2xx | Errors |
|---|---|---|---|---|
| 1 | `GET /reports/purchase-register` | `reports.view` (+ `purchase.view`) | 200 | 403 `RBAC_PERMISSION_MISSING`; 422 `ACCOUNTING_RANGE_INVALID`, `REPORTS_RANGE_TOO_LONG`, `REPORTS_PARAMS_INVALID` |
| 2 | `GET /reports/purchase-returns-register` | `reports.view` (+ `purchase.view`) | 200 | as #1 |
| 3 | `GET /reports/item-wise-purchases` | `reports.view` (+ `purchase.view`) | 200 | as #1 |
| 4 | `GET /reports/supplier-summary` | `reports.view` (+ `purchase.view`) | 200 | as #1 |
| 5 | `GET /reports/expense-register` | `reports.view` (+ `expenses.view`) | 200 | as #1 |
| 6 | `GET /reports/expense-category-summary` | `reports.view` (+ `expenses.view`) | 200 | as #1 |

Exports: `POST /reports/<key>/export|print` (T-1702).

## Permission keys

`reports.view` + `purchase.view` (#1–#4), `reports.view` + `expenses.view` (#5–#6); export/print with `reports.export` / `reports.print` + the same source key. Company scope. No key added.

## Acceptance criteria

1. On the M6/M7 demo data: purchase register totals (taxable, each tax, ITC, RCM, total) equal psql sums over posted bills; expense register totals equal psql sums over posted expenses.
2. A debit note against a bill appears in the returns register with `originalBillNumber`; item-wise purchases nets its quantity.
3. A two-category expense contributes each line to its own category in the category summary and in `groupBy=category`; the summary total equals the register total.
4. `columns=monthly` on the category summary sums across months to the total column.
5. Exports (xlsx, pdf) match the JSON totals.
6. `demo-data-entry-operator` → 403; `demo-auditor` → 200.
7. lint, typecheck, build, `i18n:check` pass; no cross-module repository import (grep).

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl + psql on your own scratch stack for AC 1–6; stop your own processes by PID. `test-engineer` later: totals vs SQL, multi-category allocation, voided handling.
