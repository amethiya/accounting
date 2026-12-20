# T-1208 — Web: stock transfers and adjustments (lists, entry forms, post, void, submit for review, reviewer editors)

**Module:** M14 Inventory core · **Build step:** 12 · **Portal:** `Frontend/web` only
**Depends on:** T-1204 and T-1205 endpoints live; T-1207 merged (section, `shared/api/inventory.ts`, `entities/godown`, `entities/stock`, namespace); T-1005 merged (`features/submit-for-review`, `entities/review-item`, `widgets/review-panel`); T-1102/T-1103 merged (`widgets/review-document` and its `editors.ts` registry).
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change.
**PO defaults this ticket builds on:** Q-INV-05 A, Q-REV-05 A, Q-REV-13 A, HANDOFF §9.4 (explicit confirmation), §5.3; proposed in T-1201: Q-INV-08 A, Q-INV-11 A, Q-INV-14 A.

> **Tests are paused.** Verification means lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

A store user enters a transfer or an adjustment quickly from a keyboard, sees available quantity per line and a clear warning before anything goes negative, and either posts it (if they may) or saves and submits it. Approvers post with an explicit confirmation; posted documents can be voided with a reason. When review is on, the document shows its review state and timeline, and the accountant can correct it from the review screen before approving.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Routes** inside `InventoryLayout` (T-1207): `/inventory/transfers` (list), `/inventory/transfers/new`, `/inventory/transfers/:id` (view; edit in place while `draft`/`returned` and allowed), and the same three for `/inventory/adjustments`. Transfers routes and tab only when `multiGodown`. | T-1207 D1. |
| D2 | **Lists** (`widgets/inventory-doc-list/`, one widget parameterised by type): Number (or "Draft"), Date, From → To (transfers) / line count (adjustments), Status chip (`enums:inventoryDocStatus.*`), Review chip (from `review`, reusing `entities/review-item`'s `ReviewStateChip`), Created by. Filters: status, date range, godown, item, search; URL state; server pagination. | Familiar list pattern (vouchers). |
| D3 | **Entry forms** (`widgets/stock-transfer-entry/`, `widgets/stock-adjustment-entry/`): header (date, from/to godown for transfers, narration); a line grid with item `Combobox` (server search on `/masters/items?itemType=goods&status=active`), quantity (`DecimalField`, 4 dp), adjustment direction (In/Out), godown per line (only with multi-godown), reason (`enums:stockAdjustmentReason.*`), line narration. **Unit cost** column on adjustment `in` lines only when the detail/stock response says `valuesVisible` (optional, placeholder "Current cost"). Each line shows **Available** in the relevant godown at the document date from one batched `GET /inventory/stock?asOf&godownId&itemIds=` call (debounced), and a `warning`-token hint when the entered out-quantity exceeds it. Keyboard: Enter adds a line, Ctrl/Cmd+Enter saves. | Speed for store staff; Q-INV-05 A warns before saving, the server's `STOCK_GOES_NEGATIVE` is still authoritative. |
| D4 | **Actions by permission and state** (all with `Can`): Save draft (`inventory.create`/`edit`); **Save & post** / **Post** (`inventory.approve`) open a confirm dialog listing date, godown(s), line count, total quantity per unit, any server warnings (`STOCK_GOES_NEGATIVE` with item, godown and resulting quantity), and "Posted documents cannot be edited, only voided"; **Submit for review** (`features/submit-for-review`, existing) when the user lacks approve, or when the server answers `REVIEW_SUBMISSION_REQUIRED` (then the dialog explains review is on and offers Submit); **Discard** (`inventory.edit`, draft only, confirm); **Void** (`inventory.delete`, posted only) via `ReasonDialog`. Under review: the document is read-only for the author while `submitted`, shows **Withdraw** while review has not started, and the `review-panel` (timeline, comments) on the right. `REVIEW_USE_REVIEW_ACTION` is never reached from the UI (buttons hidden), but is mapped. | HANDOFF §9.4; T-1204 D5/D6; T-1205 D5. |
| D5 | **Reviewer editors**: register `stock_transfer` and `stock_adjustment` in `widgets/review-document/editors.ts`, mounting the two entry widgets in reviewer mode (title "Correct before approving", Save only, per-request `companyId`). The review screen's "Will post" region shows, for `voucherPreview: null`, a translated "No accounting entry — stock movement only" panel listing the snapshot's lines (item, godown, in/out quantity); no money. | Q-REV-05 A; T-1205 D2/D4. |
| D6 | **After an action**: lists and stock queries for the company are invalidated (`['inventory', companyId, …]`), the row flashes with `rowChangedClass`, toasts use translated messages; voided documents show a `muted` status chip and their void reason. | Plan §7. |

## Scope — in

- `shared/api/inventory.ts` additions (T-1204 #1–#14), `entities/inventory-doc/` (query keys, status chip, URL codec), `widgets/inventory-doc-list/`, `widgets/stock-transfer-entry/`, `widgets/stock-adjustment-entry/`, `features/post-inventory-doc/`, `features/void-inventory-doc/`, `features/discard-inventory-doc/`, pages `TransfersPage`, `TransferPage`, `AdjustmentsPage`, `AdjustmentPage` (new + view/edit), router entries and tabs, the editors registration and null-preview panel (D5), `inventory`/`enums`/`review` namespace additions (en + hi).
- Item ledger rows (T-1207 D4) link to these pages.

## Scope — out

- Printing a transfer note (`inventory.print`, with M5's PDF stack). Physical-count entry mode. Exports. Mobile.

## Data changes / Endpoints

None (consumes T-1204, T-1205, the M40 review endpoints).

## Permission keys (UI gating only)

`inventory.view`, `inventory.create`, `inventory.edit`, `inventory.approve`, `inventory.delete`; review actions as T-1005/T-1102 already gate them. Value columns follow `valuesVisible`.

## Acceptance criteria

1. As `demo-store-user` with review off for transfers: create a transfer, see Available per line, save draft; no Post button; Submit for review is available and routes to the company's approvers.
2. As the Business Owner: Save & post shows the confirm with totals per unit and any negative-stock warning; after confirming, the document shows its number and the stock page reflects the move (values unchanged company-wide).
3. Adjustment as the Store User: no unit-cost column; as the Accountant: unit-cost column on `in` lines only.
4. Void with a reason: status Voided, reason shown, quantities revert on the stock page.
5. With the `stock_adjustment = practice` override (T-1205 seed): the store user's Post attempt is replaced by Submit; after submit the document is read-only with the review panel; Withdraw works before the firm opens it.
6. In the practice review screen, a submitted adjustment shows the "No accounting entry" panel, Edit opens the adjustment editor in reviewer mode, the saved change appears in the diff, and Approve posts it.
7. Every new string translated (en + hi keys), lint/typecheck/build/`i18n:check` pass, no raw colours, 360 px usable (line grid stacks into cards).

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live Playwright pass on a scratch stack as `demo-store-user`, the Business Owner, the Accountant and `demo-ca-manager` covering AC 1–7.
