# T-1413: Web: purchase orders (list, form, issue, close and reopen, convert to bill)

**Module:** M6 Purchase · **Build step:** 14 · **Portal:** `Frontend/web` only
**Depends on:** T-1404 endpoints live; **T-1412 merged** (chain: `shared/api/purchase.ts`, `purchase` namespace, list and entry widgets, attachments pane).
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change.
**Followed by:** T-1414.
**PO defaults this ticket builds on:** Q-REV-02 A, Q-REV-03 A, Q-SET-03 A; M6: Q-PUR-15 A, Q-PUR-16 A, Q-PUR-17 A.

> **Tests are paused.** Verification is lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

A business that orders before buying raises and sends a purchase order, sees how much of it has been billed, closes it when the rest will not come, and turns one or several open orders into a bill draft in a couple of clicks when the supplier's bill arrives.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Routes and tab:** `/purchase/orders`, `/purchase/orders/new`, `/purchase/orders/:id`; the tab and "New" show only with `features.purchaseOrders` on; existing POs still open by direct link when the feature is off. | T-1404 D1. |
| D2 | **List** reuses `widgets/purchase-document-list` with type columns: Expected date and a Billing chip (Open · Partly billed · Billed · Closed, `enums:purchaseDerivedStatus.*`); supplier bill columns hidden; filter `derivedStatus`. | |
| D3 | **Form** reuses `widgets/purchase-document-entry` with PO props: no supplier bill fields, adds Expected date and Terms; ITC and RCM columns stay (they flow into the bill). Issued POs show a **Billed / Remaining** column per line. The attachments pane is mounted (a quotation from the supplier, for example). | One entry widget. |
| D4 | **Actions:** **Issue** (`purchase.create`; confirm "Issued orders cannot be edited — cancel and re-issue"), **Save & submit** when the server answers `REVIEW_SUBMISSION_REQUIRED` (review switched on for POs), **Close / Reopen** (`purchase.edit`, optional reason), **Cancel** (`purchase.delete`, `ReasonDialog`; the translated `PURCHASE_DOCUMENT_HAS_DEPENDENTS` message names the bills that block it), **Discard**, Withdraw and review panel as T-1411. | T-1404 D2–D5. |
| D5 | **Conversion:** `features/convert-purchase-order/`. From an issued, open PO: "Create bill". On the Bills list: "Bill from orders" (`purchase.create`, feature on) → pick a supplier → `GET /purchase/conversions/candidates` → choose one or more POs (same place of supply only; mixed POS disabled with a tooltip) → a dialog of lines with Remaining prefilled and editable (0 removes) → `POST /purchase/conversions` → navigate to the new bill draft, where the user types the supplier bill number and date and adjusts rates. Bill lines from a PO show a "from PO/…/00003" source tag; the bill view lists source POs under links. | T-1404 D6–D8; Q-PUR-17 A. |
| D6 | **Reviewer editor:** register `purchase_order` in `widgets/review-document/editors.ts` (reviewer mode, additive edit). For `voucherPreview: null`, the existing translated "No accounting entry" panel. | Q-REV-05 A. |
| D7 | **i18n:** `purchase:order.*`, `purchase:convert.*`, `enums:purchaseDerivedStatus.*` (en and hi). | |

## Scope: in

Pages `PurchaseOrdersPage`, `PurchaseOrderPage`; `features/convert-purchase-order`, `features/issue-purchase-order`, `features/close-purchase-order`; API additions (T-1404 #1–#10); list and form props; editor registration; translations.

## Scope: out

GRN (Q-PUR-15 A). Emailing a PO (M23). Print (T-1415).

## Data changes / Endpoints

None.

## Permission keys (UI gating only)

`purchase.view`, `purchase.create` (new, issue, convert, submit), `purchase.edit` (edit, close, reopen, discard), `purchase.delete` (cancel).

## Acceptance criteria

1. With the feature off, no Orders tab; switching it on in Settings shows the tab.
2. `demo-data-entry-operator` creates and issues a PO → number shown, chip Open.
3. "Create bill" for 6 of 10 units → a bill draft with the source tag; after it posts, the PO shows Partly billed and Billed 6 / Remaining 4.
4. "Bill from orders" with two POs of one supplier creates one bill; two POs with different places of supply cannot be selected together.
5. Close → chip Closed and "Create bill" disabled; Reopen restores it. Cancelling a PO with a live bill shows the translated dependents message.
6. lint, typecheck, build, `i18n:check` pass; no raw colours; 360 px usable.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; a live Playwright pass on a scratch stack for AC 1–5 with screenshots; close the browser and stop scratch processes by PID.
