# T-1505: Receipt capture: upload, BullMQ extraction worker (the only caller of `extractReceipt`), suggestions from Masters and history, receipts inbox

**Module:** M7 Expenses · **Build step:** 15
**Depends on:** T-1503 merged (expenses exist; `linkReceipts`; detail reads `receipts`); **T-1502 merged** (parser contract v1.2 in `@books/shared`, real extraction); T-1501 (`expense_receipts`, error reasons, audit actions, `expenseReceiptFailure`); **T-1406 merged** (`lib/file-signature.ts` magic-byte helper and the attachment streaming headers, reused here; if T-1406 put the helper elsewhere in `lib/`, use that; never import purchase or statement internals).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `expenses.receipts.service.ts`, `expenses.receipts.repository.ts`, `expenses.receipts.controller.ts`, `expenses.receipts.routes.ts` (fills the T-1501 sub-plugin), `expenses.receipts.suggest.ts` (pure matching over data passed in), `expenses.receipts.ingest.ts` (worker body), `jobs/queues.ts` (one new queue, additive), `jobs/workers/extract-receipt.worker.ts`, the worker start-up in `main.ts` (additive), `lib/parser-client.ts` (receipt call options only), `config/constants.ts` (receipt constants, additive).
**Runs in parallel with:** T-1504 (disjoint files). **Followed by:** T-1506 (shares `jobs/queues.ts` and `main.ts`), T-1512 (web).
**PO defaults this ticket builds on:** HANDOFF §6.4 (worker only, keys not bytes, retries with backoff, "processing failed, retry" state), §9.13, §9.15, §9.11; M7: **Q-EXP-10 A, Q-EXP-11 A, Q-EXP-12 A, Q-EXP-15 A, Q-EXP-19 A**. Open question #14 is closed by product-plan §9 step 15: one shared `lib/parser-client.ts` (already where it lives).

> **Tests are paused.** Verification is lint, typecheck, build, and the live checks listed below.

## Goal

A user snaps a receipt (or uploads a PDF bill). The API stores the file and answers at once; a background worker sends the file's storage key to the parser and stores what it read. When the user opens the receipt, Node turns the raw extraction into a suggested expense: it recognises the vendor among the company's parties (by GSTIN, then by name), proposes the category used last time for that vendor, matches the GST rate to the company's tax rates, and marks the fields it is unsure of. The user checks, edits and saves; nothing is created or posted automatically. Receipts not yet used for an expense wait in a receipts inbox.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Upload** (`POST /expenses/receipts`, multipart, field `file`, optional field `expenseId`): one file per request, **10 MB** max (`writeStreamToStorage` with `maxBytes`, `FileTooLargeError` → `413 EXPENSE_RECEIPT_TOO_LARGE`); type by **magic bytes** only (PDF, JPEG, PNG, WebP; HEIC and everything else → `415 EXPENSE_RECEIPT_TYPE_INVALID`, the file removed; **Q-EXP-15 A**). Storage key `expenses/<companyId>/receipts/<receiptId>` (no user text). `file_name` sanitised as T-1406 D3 (default `receipt.<ext>`). The same file already live anywhere in the company (sha256) → `409 EXPENSE_RECEIPT_DUPLICATE { receiptId, expenseId, expenseNumber }` (**Q-EXP-10 A**: the same receipt cannot back two expenses), the new file removed. With `expenseId`: the expense must exist (`EXPENSE_NOT_FOUND`), be a `draft` (`EXPENSE_RECEIPT_LOCKED` otherwise) and have < 5 live receipts (`EXPENSE_RECEIPT_LIMIT { max: 5 }`); the receipt is linked in the same transaction (audit `EXPENSE_RECEIPT_LINKED`). Row inserted with `status = 'queued'`, audit `EXPENSE_RECEIPT_UPLOADED`; **after commit** the job is enqueued; the response is **202** with the receipt. If enqueueing fails (Redis down) the row stays `queued` and the start-up sweep (D4) picks it up; the response is still 202. | HANDOFF §6.4: never call the parser from a request. |
| D2 | **Queue and job.** `jobs/queues.ts` gains `QUEUE_NAMES.extractReceipt = 'extract-receipt'` and `extractReceiptQueue` (attempts 5, exponential backoff from 2 s, `removeOnComplete/Fail: true`). Payload `{ companyId, receiptId }` only; nothing else about the company or the file travels through Redis. Job id = `receipt:<receiptId>:<attempt-round>` so a duplicate enqueue is a no-op. `extract-receipt.worker.ts` only wires the queue to `expenses.receipts.ingest.ts`; it is the **only** caller of `extractReceipt` (HANDOFF §9.15). Started from `main.ts` beside the other workers. | Same shape as the statement worker. |
| D3 | **Worker body** (`ingest.ts`). (1) Company-scoped transaction (the statement worker's scoping pattern): load the live receipt `FOR UPDATE`; skip if deleted or already `extracted`; set `processing`, `attempts + 1`; commit. (2) **No transaction open:** `extractReceipt({ filePath: storage_key, fileType: content_type === 'application/pdf' ? 'pdf' : 'image' })`. (3) Company-scoped transaction: store the Zod-validated response in `extraction`, `status = 'extracted'`, `processed_at = now()`, `error_code = null`. **Failures:** `ParserRejectedError` → `failed` with the mapped code (`UNREADABLE_FILE` → `RECEIPT_UNREADABLE`, `UNSUPPORTED_FILE_TYPE`/`FILE_NOT_FOUND` → `RECEIPT_UNSUPPORTED`, `NO_TEXT_FOUND` → `RECEIPT_NO_TEXT`, `OCR_UNAVAILABLE` → `RECEIPT_OCR_UNAVAILABLE`, `TOO_MANY_PAGES` → `RECEIPT_TOO_MANY_PAGES`, `PASSWORD_REQUIRED`/`PASSWORD_INCORRECT` → `RECEIPT_PASSWORD_PROTECTED`, `CONTRACT_MISMATCH` → `RECEIPT_CONTRACT_MISMATCH`) and BullMQ `UnrecoverableError`; `AppError PARSER_*` (unreachable, bad response) → rethrow for retry, and on the last attempt set `failed` / `RECEIPT_PARSER_UNAVAILABLE`. Logs carry ids, status, error codes and timings only, never extracted values. No audit row for extraction (no human actor). | Retryable vs not, as T-0402. |
| D4 | **Start-up sweep.** When the worker starts, a platform-scope read lists live receipts `queued`, or `processing` for more than 10 minutes (`expense_receipts_pending_idx`), and enqueues each (payload as D2). Covers a laptop that was off or Redis that was down at upload time. | Local-first resilience. |
| D5 | **`lib/parser-client.ts`:** `extractReceipt` switches to `{ timeoutMs: PARSER_EXTRACT_TIMEOUT_MS, typedRejections: true }` so the parser's typed 422s become `ParserRejectedError` (the v1.2 error codes come from T-1502's `parserErrorCode`). No other change to the client; the header comment's "workers only" rule stays true. | Receipts need the same typed handling as statements. |
| D6 | **Suggestion on read** (`expenses.receipts.suggest.ts`, pure; the service gathers the inputs). Computed when a receipt is `extracted`, every time it is read, so it reflects current Masters. Inputs: the extraction, company GSTIN and state, active supplier/both parties (`mastersService.listPartyNamesForMatching` plus GSTINs), active tax rates, the company's recent expenses for the matched vendor. Rules: **vendor GSTIN** = the first extracted GSTIN that is not the company's own, preferring `checksumValid` ones; **party** = active supplier/both party with exactly that GSTIN (`by: 'gstin'`), else the best fuzzy name match (`lib/fuzzy.ts`) with score ≥ `RECEIPT_PARTY_MATCH_MIN` (0.85) (`by: 'name'`), else none (the suggestion carries `vendorName` and `vendorGstin` as typed-vendor fields); **category** = the first line's category of the most recent non-discarded expense with that party, or (no party) the same vendor GSTIN or normalised vendor name, when still usable (`by: 'history'`), else null; **tax rate** = null when no vendor GSTIN (an unregistered vendor charges no GST, Q-PUR-05 A); else the active rate (cess 0) equal to the extracted `taxRate` (`by: 'exact'`); else, when `taxAmount` and `total` are present and `total > taxAmount`, the implied rate `taxAmount / (total − taxAmount) × 100` matched to the nearest active rate within 0.5 points (`by: 'implied'`); else null. **Amount** = `total`, else `subtotal + taxAmount`, else null; `pricesIncludeTax: true`. **Date** = extracted date; `vendorBillNumber` = `invoiceNumber` (trimmed to 40); `vendorBillDate` = date. Payment fields are left to the form's defaults. `lowConfidenceFields` = fields whose parser confidence < `RECEIPT_LOW_CONFIDENCE` (0.8) plus any field whose match was `name` or `implied`. Decimal arithmetic with `decimal.js` only. | Business meaning stays in Node (HANDOFF §6.3); **Q-EXP-19 A**: suggestions never create a draft. |
| D7 | **Inbox and visibility (Q-EXP-11 A, Q-EXP-12 A).** Unlinked receipts stay until someone links or removes them (no expiry). Every `expenses.view` holder in the company sees every receipt. | Simple; the inbox is shared work. |
| D8 | **Unlink and remove.** Unlink (`expenses.edit`): only while the linked expense is a `draft` (including under review; evidence, not content, as T-1406 D4); audit `EXPENSE_RECEIPT_UNLINKED`. Remove (soft delete; `expenses.edit` **and** (uploader **or** `expenses.approve`)): only when unlinked or linked to a `draft`; once the expense posts, its receipts are permanent (`EXPENSE_RECEIPT_LOCKED`). The file stays on disk. Audit `EXPENSE_RECEIPT_REMOVED`. | Posted books keep their evidence. |
| D9 | **Download** streams the file with the T-1406 D5 headers (sniffed `Content-Type`, `inline` or `attachment` with `?download=1`, `nosniff`, `private, no-store`, `CSP: sandbox; default-src 'none'`). | No inline execution from user files. |
| D10 | **Retry** (`expenses.create`): only a `failed` receipt (`409 EXPENSE_RECEIPT_STATE_INVALID { status }` otherwise); resets to `queued`, clears `error_code`, enqueues a new round; 202. | HANDOFF §6.4 "processing failed, retry". |

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

Shapes (T-1501, `@books/shared/expenses`):

- `receiptExtractionView = { vendorName, gstins: [{ value, checksumValid }], invoiceNumber, date, subtotal, taxAmount, cgst, sgst, igst, cess, taxRate, total, confidence, fieldConfidence: { vendor, date, total, taxAmount, invoiceNumber, subtotal }, warnings: string[], ocrUsed, pageCount }` (camelCase copy of the parser response; `vendor` → `vendorName`)
- `expenseSuggestion = { body: { date?, partyId?, vendorName?, vendorGstin?, vendorBillNumber?, vendorBillDate?, pricesIncludeTax: true, lines: [{ categoryId: uuid | null, amount: string | null, taxRateId: uuid | null }] }, matches: { party: { id, name, by: 'gstin'|'name', score } | null, category: { id, name, by: 'history' } | null, taxRate: { id, name, rate, by: 'exact'|'implied' } | null }, lowConfidenceFields: string[] }`
- `expenseReceiptView = { id, fileName, contentType, sizeBytes, status, errorCode, attempts, expense: { id, number, status } | null, uploadedBy: { id, name }, createdAt, processedAt, extraction: receiptExtractionView | null, suggestion: expenseSuggestion | null }` (list items omit `suggestion`)

| # | Method, path | Key (+ rule) | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `POST /expenses/receipts` | `expenses.create`; with `expenseId` also `expenses.edit` | multipart: `file`, `expenseId?` | 202 `{ receipt: expenseReceiptView }` | 400 no file / bad `expenseId`; 404 `EXPENSE_NOT_FOUND`; 409 `EXPENSE_RECEIPT_DUPLICATE`, `EXPENSE_RECEIPT_LOCKED`, `EXPENSE_RECEIPT_LIMIT`; 413 `EXPENSE_RECEIPT_TOO_LARGE`; 415 `EXPENSE_RECEIPT_TYPE_INVALID` |
| 2 | `GET /expenses/receipts` | `expenses.view` | `?status&linked=true\|false&uploadedBy=me&from&to&page&pageSize&sort=createdAt&order` | 200 `Paginated<expenseReceiptView>` | 400 |
| 3 | `GET /expenses/receipts/:id` | `expenses.view` | — | 200 `{ receipt: expenseReceiptView }` (with `suggestion` when extracted) | 404 `EXPENSE_RECEIPT_NOT_FOUND` (also for a removed one) |
| 4 | `GET /expenses/receipts/:id/content` | `expenses.view` | `?download=0\|1` | 200 file stream (D9) | 404 |
| 5 | `POST /expenses/receipts/:id/retry` | `expenses.create` | `{}` | 202 `{ receipt }` | 404; 409 `EXPENSE_RECEIPT_STATE_INVALID` |
| 6 | `POST /expenses/receipts/:id/unlink` | `expenses.edit` | `{}` | 200 `{ receipt }` | 404; 409 `EXPENSE_RECEIPT_LOCKED`, `EXPENSE_RECEIPT_STATE_INVALID` (not linked) |
| 7 | `DELETE /expenses/receipts/:id` | `expenses.edit`; uploader or `expenses.approve` (D8) | — | 204 | 404; 409 `EXPENSE_RECEIPT_LOCKED`; 403 `RBAC_PERMISSION_MISSING { permission: 'expenses.approve' }` |

Linking an existing receipt to an expense is T-1503's `receiptIds` on create/update; upload-and-link is #1 with `expenseId`. The multipart route registers a per-route body limit of 10 MB.

## Permission keys

`expenses.view` (#2, #3, #4), `expenses.create` (#1, #5), `expenses.edit` (#1 with `expenseId`, #6, #7), `expenses.approve` (#7 for someone else's file), company scope, admitting assignment; firm users via `ca_firm`. **No key added.**

## Scope: in

Everything under *Files*.

## Scope: out

The parser's own extraction (T-1502). Auto-creating drafts from receipts (Q-EXP-19 A). Scanning purchase bills into purchase documents (**Q-EXP-14 A**: a later purchase follow-up reuses this pipeline). Thumbnails, image resizing, virus scanning. Line-item extraction. Learning categorisation rules beyond "last used for this vendor". Mobile app (M37). Web (T-1512).

## Data changes

None (table from T-1501).

## Acceptance criteria

1. Scratch stack with the parser from T-1502 running on its own port and the same `FILE_STORAGE_PATH`: as `demo-data-entry-operator` (Company A), upload fixture R1 (digital PDF) → 202 `queued`; within seconds `GET` shows `extracted`, the extraction, and a suggestion whose `partyId` is the seeded party with that GSTIN (create one first if the seed has none matching the fixture GSTIN) with `by: 'gstin'`, the 18 % tax rate `by: 'exact'`, amount = total, bill number and date filled.
2. R2 (vendor GSTIN followed by the buyer's): when the company's GSTIN is set to the fixture's buyer GSTIN, the suggestion's vendor GSTIN is the other one. R4 (no GSTIN): `taxRateId: null`, typed vendor name, category from history after one expense with that vendor name exists.
3. Create an expense from the suggestion with `receiptIds: [id]` → the receipt shows `expense: { id, number: null, status: 'draft' }`; the inbox (`linked=false`) no longer lists it; the expense detail lists it and `EXPENSE_RECEIPT_MISSING` is gone.
4. Uploading R1 again → 409 `EXPENSE_RECEIPT_DUPLICATE` naming the first receipt and its expense. A `.txt` renamed `.jpg` → 415; an 11 MB file → 413; a sixth receipt on one expense → 409 `EXPENSE_RECEIPT_LIMIT`.
5. Stop the parser and upload R3 → `queued`/`processing`, then after the retries `failed` with `RECEIPT_PARSER_UNAVAILABLE`; start the parser, `POST …/retry` → `extracted`. With `OCR_ENGINE=none`, R3 → `failed` / `RECEIPT_OCR_UNAVAILABLE` without retries; R7 → `RECEIPT_NO_TEXT`.
6. Stop the API while a receipt is `queued` (Redis flushed or the job removed), start it again → the sweep enqueues it and it is extracted.
7. After the expense posts: unlink and delete → 409 `EXPENSE_RECEIPT_LOCKED`; content download still works with the D9 headers (check with `curl -I`). Before posting: a Data-Entry Operator cannot delete a receipt uploaded by someone else (403); `demo-ca-manager` can.
8. No request handler imports `extractReceipt` (`grep`); the worker is its only caller; Redis job payloads contain only `companyId` and `receiptId`; API logs contain no extracted amounts or names. lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl on a scratch stack (own Postgres, Redis, API and parser ports, never the reserved ones) with the T-1502 fixtures for AC 1–8; stop every process you started by PID. `test-engineer` later: suggestion unit tests (GSTIN pick, implied rate, history), worker retry and unrecoverable paths, permission matrix for #1–#7, duplicate-file race, tenant isolation of receipts and content.
