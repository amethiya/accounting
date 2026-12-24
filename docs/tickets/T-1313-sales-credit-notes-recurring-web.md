# T-1313: Web: credit notes (return and value adjustment from an invoice) and recurring invoice profiles

**Module:** M5 Sales · **Build step:** 13 · **Portal:** `Frontend/web` only
**Depends on:** T-1305 and T-1306 endpoints live; T-1311 merged.
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change.
**Runs in parallel with:** T-1312 and T-1314 only in separate worktrees (shared `sales` namespace and `shared/api/sales.ts`).
**PO defaults this ticket builds on:** Q-REV-01 A, Q-REV-03 A, HANDOFF §9.4; M5: Q-SAL-08 A, Q-SAL-11 A, Q-SAL-12 A, Q-SAL-16 A.

> **Tests are paused.** Verification is lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

From any posted invoice, a user starts a credit note in one click, either taking goods back or giving a value reduction, and can never credit more than is left. Separately, a business sets up rent, AMC or retainer invoices once and finds a ready draft waiting on each due date, with a clear notice when a profile has paused and why.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Credit-note routes:** `/sales/credit-notes` (list, tab always shown with Invoices) and `/sales/credit-notes/:id`. There is no "New" button on the list: creation starts from an invoice (T-1305 #3). On a posted invoice's page: "Create credit note" (`sales.create`) → a small dialog choosing **Goods return** or **Value adjustment** → `POST /sales/invoices/:id/credit-note` → the new draft. | T-1305 D4. |
| D2 | **Credit-note form** (`widgets/credit-note-entry/`, a thin wrapper around the entry widget's line and totals parts; no customer, place of supply or ledger fields, which show read-only from the invoice): date, reason (required to submit or post), notes. **Return** grid: one row per invoice line with Invoiced qty, Already returned, Remaining, Return qty (`DecimalField`, ≤ Remaining, 0 removes the row), godown (multi-godown), computed taxable and tax. **Adjustment** grid: pick invoice lines (`Combobox` of the invoice's lines) and enter a taxable amount ≤ remaining creditable. Live totals use `computeCreditLine` / `computeSalesTax` from `@books/shared` (display only; the server wins). | Mirrors T-1305 D2/D3; prevents over-crediting before the server does. |
| D3 | **Credit-note actions:** Save, Save & submit, Post (`sales.approve`, confirm dialog showing the reversed voucher lines (Dr Sales, Dr output tax, Cr customer) and, for returns, the stock coming back in), Discard, Cancel (`sales.delete`, `ReasonDialog`), Withdraw, review panel. The invoice page lists its credit notes under links and shows per-line Credited quantity and value. | T-1305 D5–D8. |
| D4 | **Recurring routes:** `/sales/recurring` (list: Name, Customer, Schedule summary ("Every month on day 5"), Next run, Generated, Status chip with pause reason), `/sales/recurring/new`, `/sales/recurring/:id`. The tab shows only with `recurringInvoices` on. | T-1306. |
| D5 | **Recurring form:** name; **template** = the T-1311 entry widget in `template` mode (no date or number; a "Due in N days" field instead of a due date); **schedule** section (repeat every N week/month/year, day of month for month/year, start date, end: never / on date / after N invoices) with a live "Next 6 invoice dates" preview from the server's `upcoming` after save (and a local preview with the same rules before save is **not** built, to avoid two schedule implementations). Template totals are shown from the live compute. | Single schedule implementation (T-1306 D2). |
| D6 | **Recurring actions:** Pause, Resume (with a "Create the missed invoices too" checkbox → `catchUp`), End (confirm: final), **Run now** (`sales.create`; toast lists the drafts created with links). Detail shows recent generated invoices (links to their drafts), and a `warning`-token banner when paused for `generation_failed` (the translated `lastError.code`, with a link to the item, customer or tax rate when the code identifies one) or `owner_no_access` ("The person who set this up no longer has access — edit and save to take it over"). Copy states plainly that generated invoices are drafts and are never sent or posted automatically. | T-1306 D3–D7; HANDOFF §9.4. |
| D7 | **Reviewer editor:** register `credit_note` in `widgets/review-document/editors.ts`. | Q-REV-05 A. |
| D8 | **i18n:** `sales:creditNote.*`, `sales:recurring.*`, `enums:creditNoteKind.*`, `enums:recurringStatus.*`, `enums:recurringUnit.*`, `enums:recurringPauseReason.*` (en and hi). | |

## Scope: in

Pages `SalesCreditNotesPage`, `SalesCreditNotePage`, `SalesRecurringListPage`, `SalesRecurringPage`; `widgets/credit-note-entry`, `widgets/recurring-schedule-form`; `features/create-credit-note`, `features/manage-recurring-profile` (pause, resume, end, run now); API additions (T-1305 #1–#7, T-1306 #1–#6); invoice-page additions (D1, D3); editor registration.

## Scope: out

PDF (T-1314). Refunds (M8). Recurring for other document types. Mobile.

## Permission keys (UI gating only)

`sales.view`, `sales.create` (create credit note, recurring create, run now, submit), `sales.edit` (edit, discard, pause, resume, end), `sales.approve` (post), `sales.delete` (cancel).

## Acceptance criteria

1. From the seeded posted invoice, "Create credit note → Goods return" opens a draft with Remaining per line. Returning 1 of 3 units shows taxable 1,125.00 with CGST and SGST 101.25 each before saving; posting shows the reversed voucher and stock coming in; the invoice then shows Credited 1 on that line.
2. Entering more than Remaining is prevented in the field, and a stale page that still sends too much shows the translated `SALES_CREDIT_NOTE_EXCEEDS_INVOICE` with the remaining amount.
3. Value adjustment of 100.00 on a line shows its tax and total; submit by `demo-sales-user` shows the number; `demo-ca-manager` approves it from the review screen.
4. Create a monthly recurring profile; after save the six upcoming dates show and clamp at month end; Run now creates today's draft when due and the toast links to it.
5. A profile paused for `generation_failed` shows the banner with the reason; Resume with catch-up creates the missed drafts.
6. With `recurringInvoices` off, the Recurring tab is hidden.
7. Every new string is translated, lint, typecheck, build and `i18n:check` pass, there are no raw colours, and 360 px is usable.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; a live Playwright pass (scratch stack, worker running) as the Business Owner, `demo-sales-user` and `demo-ca-manager` covering AC 1–7.
