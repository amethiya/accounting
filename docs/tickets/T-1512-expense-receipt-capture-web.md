# T-1512: Web: receipt capture (snap or upload, processing state, prefill from the suggestion with low-confidence highlights, receipt preview beside the form, receipts inbox)

**Module:** M7 Expenses · **Build step:** 15 · **Portal:** `Frontend/web` only
**Depends on:** **T-1511 merged** (chain: extends `shared/api/expenses.ts`, the `expenses` namespace, `widgets/expense-entry` and `widgets/expenses-layout`); T-1505 endpoints live (and T-1502's parser running for the live check).
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change; a contract gap goes back to `architect`.
**Followed by:** T-1513.
**PO defaults this ticket builds on:** HANDOFF §6.4 ("processing failed, retry" state), §7.3; M7: **Q-EXP-10 A, Q-EXP-11 A, Q-EXP-12 A, Q-EXP-15 A, Q-EXP-16 A, Q-EXP-19 A**.

> **Tests are paused.** Verification is lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

"Snap a receipt and have the entry filled in" (PRD §4.8). On a phone the user taps **Scan receipt**, takes a photo, and lands on the new-expense form with the receipt beside it; a few seconds later the vendor, date, bill number, amount and GST rate fill in, with the fields the system is unsure of highlighted for checking. On a desktop they drop a PDF bill. Receipts uploaded without finishing an expense wait in a Receipts tab, where anyone in the company can turn them into expenses.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Entry points.** (a) **Scan receipt** button in the Expenses list header and empty state (`expenses.create`): a hidden `<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" capture="environment">` (camera on phones, file picker on desktop); after upload it navigates to `/expenses/new?receipt=<id>`. (b) Drag-and-drop or "Attach receipt" inside the entry form's Receipt region (T-1511 D4), which uploads with `expenseId` when the expense already exists (draft) or holds the receipt id to send as `receiptIds` on the first save. (c) "Create expense" from a Receipts-tab row → `/expenses/new?receipt=<id>`. Client-side pre-checks only for size (10 MB) and type, with the server's 413/415 still handled; HEIC shows "Take a JPEG photo or export as JPEG" (Q-EXP-15 A). | PRD §4.8, §6 (mobile camera). |
| D2 | **Feature slices:** `features/upload-expense-receipt` (multipart upload with progress, `AbortController`), `features/retry-expense-receipt`, `features/unlink-expense-receipt`, `features/remove-expense-receipt` (confirm), `entities/expense-receipt` (query keys `['expenses', companyId, 'receipts', …]`, `ReceiptStatusChip`: Queued · Reading · Read · Failed, failure reason from `expenses:receipts.failure.<code>`), API functions added to `shared/api/expenses.ts`. | FSD. |
| D3 | **Processing state.** While a receipt is `queued`/`processing`, poll `GET /expenses/receipts/:id` every 1.5 s (TanStack Query `refetchInterval`, stops on `extracted`/`failed` or after 2 minutes, then a "Still reading — you can keep typing" note). `failed` shows the translated reason and **Retry** (`expenses.create`) and the user can always type the expense by hand. Polling stops when the component unmounts. | HANDOFF §6.4. |
| D4 | **Prefill** (on `extracted`, once per receipt, never overwriting a field the user already changed since the form opened): date, vendor (party when `matches.party`, else typed vendor name and GSTIN), vendor bill no., bill date, "amounts include GST" on, one line with category (when `matches.category`), amount and GST rate (when `matches.taxRate`). Fields named in `lowConfidenceFields` get a `warning`-token outline and a small "Check this" hint; a match `by: 'name'` shows "Matched by name: <party>" with a one-click "Not this vendor" that clears it; `by: 'implied'` on the GST rate shows "Rate worked out from the tax amount". Extracted CGST/SGST/IGST and total are shown read-only in a collapsible "Read from receipt" box so the user can compare with the live totals; if the computed total differs from the extracted total by more than ₹1, a `warning` hint shows both. Nothing is saved until the user saves (**Q-EXP-19 A**); saving sends `receiptIds`. | The user checks; the machine never decides. |
| D5 | **Receipt preview** in the entry form's Receipt region (desktop: right column, sticky; phone: collapsible panel above the lines): images via `GET …/content` fetched as a blob (object URL revoked on unmount) with zoom and rotate (view only); PDFs in a sandboxed `<iframe>` of the blob URL, with a "Download" fallback. Multiple receipts (≤ 5) as thumbnails/tabs. Each shows status, uploader and time; **Unlink** and **Remove** follow the T-1505 D8 rules (hidden when not allowed; posted expenses show receipts read-only). The expense view (T-1511 D7) shows the same preview read-only. | The reviewer sees the source beside the figures. |
| D6 | **Receipts tab** (`/expenses/receipts`, `widgets/expense-receipt-inbox`): unlinked receipts by default (filter: All · Not used yet · Used; status; uploaded by me; date range), columns thumbnail/file name, uploaded by, uploaded at, status chip, read vendor and total (from the extraction, muted when low confidence), actions Create expense · Retry · Remove. A "Used" receipt links to its expense. Server pagination. | Q-EXP-11 A, Q-EXP-12 A. |
| D7 | **Duplicate receipt** (409 `EXPENSE_RECEIPT_DUPLICATE`): a dialog "This receipt was already uploaded" with links to the earlier receipt and, when set, its expense (number or "Draft") (**Q-EXP-10 A**). | Stops double claims at the door. |
| D8 | **Reviewer** sees the receipt preview inside the review document view (register the region in the expense editor/viewer from T-1511 D8; additive). | Q-REV-05 A. |
| D9 | **i18n and theme:** `expenses:receipts.*` (including `failure.RECEIPT_*` for every `expenseReceiptFailure` code and the parser warning codes shown in "Read from receipt"), en and hi; tokens only; 360 px usable (camera flow tested at 360 × 740). | |

## Scope: in

The slices in D2, `widgets/expense-receipt-inbox`, the Receipt region of `widgets/expense-entry` and the expense view, the Receipts tab in `widgets/expenses-layout`, router entry, translations.

## Scope: out

A native camera UI or image cropping (the OS camera is used). Offline capture queue (M37 mobile). Scanning purchase bills (Q-EXP-14 A). Recurring (T-1513).

## Data changes / Endpoints

None (consumes T-1505 #1–#7 and T-1503 `receiptIds`).

## Permission keys (UI gating only)

`expenses.view` (Receipts tab, preview), `expenses.create` (scan, upload, retry, create from receipt), `expenses.edit` (attach to an existing draft, unlink, remove own), `expenses.approve` (remove someone else's).

## Acceptance criteria

1. Phone viewport (360 × 740) as `demo-data-entry-operator`: Scan receipt → choose fixture R3 (photo) → the form opens with the receipt preview and "Reading…"; within seconds date, amount and GST fill in, low-confidence fields outlined; save & submit → the expense lists a paper-clip and the reviewer sees the receipt beside the figures.
2. Desktop: drop R1 (digital PDF) on the new-expense form → vendor matched by GSTIN to the seeded party, bill number and date filled, one line with the history category; the "Read from receipt" box shows CGST/SGST equal to the live totals.
3. With the parser stopped: the receipt goes to Failed with the translated reason; Retry after starting the parser fills the form; typing by hand worked meanwhile.
4. Uploading R1 a second time shows the duplicate dialog linking the first receipt and its expense.
5. Receipts tab: a receipt uploaded without saving the expense is listed under "Not used yet"; Create expense prefills; after saving it moves to "Used" with a link.
6. A posted expense shows its receipts read-only (no Unlink/Remove); a draft's receipt can be unlinked and removed by its uploader; another operator sees no Remove on it.
7. Blob URLs are revoked on navigation (no leaked object URLs in the Playwright console check); polling stops after leaving the page (network tab).
8. Every new string translated (en and hi), lint, typecheck, build and `i18n:check` pass, no raw colours.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; a live Playwright pass on a scratch stack (own Postgres, Redis, API, parser and Vite ports, never the reserved ones) with the T-1502 fixtures for AC 1–8, screenshots attached; close the browser and stop your scratch processes by PID when done.
