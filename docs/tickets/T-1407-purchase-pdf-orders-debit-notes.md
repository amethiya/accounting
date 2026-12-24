# T-1407: Branded PDFs for purchase orders and debit notes

**Module:** M6 Purchase · **Build step:** 14
**Depends on:** **T-1307 merged** (`lib/pdf.ts`, `lib/html.ts`, `lib/amount-in-words.ts`, `brandingService.getDocumentBrand`, `documents` i18n namespace, server money formatter); T-1404 and T-1405 merged (document detail reads for both types).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `modules/purchase/pdf/` (`purchase.pdf.model.ts`, `purchase.pdf.template.ts`, `purchase.pdf.styles.ts`, `purchase.pdf.service.ts`), `purchase.pdf.routes.ts` (fills the T-1401 sub-plugin), additive keys in `i18n/locales/{en,hi}/documents.json`.
**Followed by:** T-1415 (web print menu).
**PO defaults this ticket builds on:** Q-UI-03 A, Q-UI-08 A, Q-LANG-04 A, Q-LANG-05 A, Q-LANG-06 A, Q-REV-04 A; M5 precedents Q-SAL-17 A, Q-SAL-23 A; M6: **Q-PUR-25 A** (POs and debit notes print; bills do not, because the supplier's own bill is the document and is attached).

> **Tests are paused.** Verification is lint, typecheck, build, and the live checks listed below.

## Goal

A purchase order or a debit note prints as a clean branded PDF that the business sends to its supplier, styled from the partner's brand tokens with the company's logo, in the company's language, with no colour hard-coded.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Reuse the T-1307 libraries, not the sales templates.** Purchase writes its own model, template and styles under `modules/purchase/pdf/`; it imports only `lib/pdf.ts`, `lib/html.ts`, `lib/amount-in-words.ts`, `@books/theme` `generateCssVars`, and `brandingService` / `profileService` / `settingsService` public functions. It never imports `modules/sales/pdf/*`. | Module boundaries (HANDOFF §3.1). Some CSS duplication is accepted. |
| D2 | **Styles:** CSS references only `var(--color-*)`, the brand radius and font variables; **no colour literals** in `modules/purchase/pdf/**` (same lint check as T-1307 D4). | HANDOFF §9.6. |
| D3 | **Model.** Title `documents:title.purchaseOrder` / `documents:title.debitNote`. "From" block = the company (name, address, GSTIN, state); "To" block = the supplier snapshot (name, address, GSTIN or "Unregistered", state). Meta: number, date, expected delivery date (PO), place of supply, supplier reference; for a debit note the original bill (internal number, supplier bill number and date) and the reason. Line table: #, item and description, HSN/SAC, qty, unit, rate, discount, taxable, GST %, CGST+SGST (or UTGST) or IGST per regime, cess only when any, a "Reverse charge" marker column only when any line is RCM. Totals: taxable, each tax, RCM tax shown as "Tax payable by recipient under reverse charge" (not added), round-off, total. Amount in words (English Indian system, Q-SAL-17 A precedent). Terms (PO terms, else print-settings terms), notes, signature block "For <company>". ITC eligibility is **internal** and never printed. No product attribution. | What a supplier needs; Rule 46-style fields where relevant. |
| D4 | **Watermarks:** "Draft" without a number; "Cancelled" when `voided`; "Pending review" when numbered, under review and `print.watermarkPendingReview` is on. Discarded → 409 `PURCHASE_DOCUMENT_STATE_INVALID`. | T-1307 D9. |
| D5 | **Errors:** a renderer failure (missing browser, timeout, crash) maps to `503 PURCHASE_PDF_UNAVAILABLE`. | Module-owned reason (T-1401). |

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

| # | Method, path | Key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /purchase/orders/:id/pdf` | `purchase.print` | `?download=0\|1` | 200 `application/pdf`; `inline` or `attachment`; filename = number with `/` → `-`, or `draft-<shortid>.pdf`; `Cache-Control: no-store` | 404 `PURCHASE_DOCUMENT_NOT_FOUND` (also when the type does not match the path); 409 `PURCHASE_DOCUMENT_STATE_INVALID`; 503 `PURCHASE_PDF_UNAVAILABLE` |
| 2 | `GET /purchase/debit-notes/:id/pdf` | `purchase.print` | `?download` | as #1 | as #1 |

## Permission keys

`purchase.print`, company scope, admitting assignment. Every `purchase.view` holder in the seed also holds `purchase.print`. **No key added.**

## Scope: in

Everything under *Files*; `documents:title.purchaseOrder`, `.debitNote`, labels for "From", "To", "Expected delivery", "Original bill", "Supplier bill no.", "Reverse charge", "Tax payable by recipient under reverse charge" (en and hi).

## Scope: out

Bill PDFs (Q-PUR-25 A). Emailing or sharing (M23). Bulk print. Web (T-1415).

## Data changes

None.

## Acceptance criteria

1. An issued PO → PDF with title "Purchase Order", number, supplier block, line table and totals; `download=1` saves `PO-<fy>-00001.pdf`.
2. A posted debit note with an RCM line shows the reverse-charge column and the "payable by recipient" tax line, and the total excludes it; the original bill's supplier bill number appears.
3. A draft PO shows "Draft"; a voided debit note shows "Cancelled"; a discarded document → 409.
4. With the brand JSON changed and `pnpm db:seed` re-run, the PDF colours change; `grep` finds no colour literal in `modules/purchase/pdf/**`.
5. With Chromium missing on the scratch stack → 503 `PURCHASE_PDF_UNAVAILABLE`.
6. lint, typecheck, build and `i18n:check` pass.

## Verification (tests paused)

curl on a scratch stack, saving the PDFs and opening them; grep for AC 4. `test-engineer` later: model snapshot tests, escaping of supplier names and notes.
