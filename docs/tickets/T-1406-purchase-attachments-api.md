# T-1406: Bill attachments: upload, list, view and remove the supplier's bill image or PDF

**Module:** M6 Purchase · **Build step:** 14
**Depends on:** T-1402 merged (documents exist; detail already reads `attachments`); T-1401 (`purchase_attachments` table, error reasons, audit actions).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `purchase.attachments.service.ts`, `purchase.attachments.repository.ts`, `purchase.attachments.routes.ts` (fills the T-1401 sub-plugin), `lib/file-signature.ts` **only if** no magic-byte helper already exists in `lib/` or the statement module's exports (prefer reusing one; never import statement internals); seed additions in `db/seeds/seed-purchase.ts` are **not** made here (T-1403 owns that file; see AC 7).
**Runs in parallel with:** T-1403, T-1404, T-1405 (disjoint files).
**Followed by:** T-1412 (web pane).
**PO defaults this ticket builds on:** HANDOFF §6.4 (local file storage, keys not bytes), §9.11 (local only); M6: **Q-PUR-24 A**. PRD §4.4 "attach the bill image/PDF". M17 Document vault is not built; this ticket stores purchase attachments with the existing `lib/file-storage.ts` and M17 may later index them.

> **Tests are paused.** Verification is lint, typecheck, build, and the live checks listed below.

## Goal

The person entering a bill attaches the supplier's bill (a phone photo or the PDF they received), so the accountant reviewing it sees the source document beside the figures. Files are stored locally under the company, are never executed or rendered by the server, and stay with the bill after it posts.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Any purchase document type** may carry attachments (bill, PO, debit note); the routes are type-agnostic under `/purchase/documents/:id/attachments`. The document must exist in the company (`PURCHASE_DOCUMENT_NOT_FOUND`) and not be `discarded` or `voided` for uploads (`PURCHASE_ATTACHMENT_LOCKED`). | One mechanism. |
| D2 | **Limits (Q-PUR-24 A):** at most **5 live attachments** per document (`PURCHASE_ATTACHMENT_LIMIT { max: 5 }`), **10 MB** each (`writeStreamToStorage` with `maxBytes`; `FileTooLargeError` → `413 PURCHASE_ATTACHMENT_TOO_LARGE { maxBytes }`), one file per request (multipart field `file`). Types decided by **magic bytes**, never by the client's content type or extension: PDF `%PDF-`, JPEG `FF D8 FF`, PNG `89 50 4E 47 0D 0A 1A 0A`, WebP `RIFF????WEBP`; anything else → `415 PURCHASE_ATTACHMENT_TYPE_INVALID` and the stored file is removed. The same file twice on one document (same SHA-256, live) → `409 PURCHASE_ATTACHMENT_DUPLICATE`. | Safe, simple, enough for a bill. |
| D3 | **Storage key** `purchase/<companyId>/<documentId>/<attachmentId>` (no user text in the key). `file_name` = the client's name, stripped of path segments and control characters, trimmed to 200 chars (default `bill.<ext>`). The row is inserted in the request transaction after the file is fully written; if the transaction fails, the file is removed after rollback (best effort, logged). | HANDOFF §6.4. |
| D4 | **Who may add:** `purchase.edit` holders, at any status except `discarded`/`voided` (an attachment is evidence, not document content, so it does **not** go through the review engine and does not bump `version`). **Who may remove:** the uploader or a `purchase.approve` holder, and only while the document is still a `draft` (including under review); once posted or issued, attachments are permanent. Removal is a soft delete (`deleted_at/by`); the file stays on disk. | Posted books keep their evidence (§9.10 spirit). |
| D5 | **Download** streams the stored file with `Content-Type` = the sniffed type, `Content-Disposition: inline; filename*=UTF-8''<encoded name>` (or `attachment` with `?download=1`), `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`, and `Content-Security-Policy: sandbox; default-src 'none'`. It needs `purchase.view` and the `X-Company-Id` header (the web fetches it as a blob). | No inline execution from user files. |
| D6 | **Audit:** `PURCHASE_ATTACHMENT_ADDED` and `PURCHASE_ATTACHMENT_REMOVED` (entity `purchase_attachment`, with document id, file name, size, sha256). The review timeline is unchanged. | |
| D7 | **Detail and summary:** T-1402's detail lists live attachments and the summary carries `attachmentCount`; no change to those shapes here. The review snapshot's `attachments` count (T-1403 D4) reads the same repository function. | Contract fixed in T-1401. |

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

| # | Method, path | Key (+ rule) | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `POST /purchase/documents/:id/attachments` | `purchase.edit` | `multipart/form-data`, field `file` | 201 `{ attachment: { id, fileName, contentType, sizeBytes, uploadedBy: { id, name }, createdAt } }` | 404 `PURCHASE_DOCUMENT_NOT_FOUND`; 409 `PURCHASE_ATTACHMENT_LOCKED`, `PURCHASE_ATTACHMENT_LIMIT`, `PURCHASE_ATTACHMENT_DUPLICATE`; 413 `PURCHASE_ATTACHMENT_TOO_LARGE`; 415 `PURCHASE_ATTACHMENT_TYPE_INVALID`; 400 no file |
| 2 | `GET /purchase/documents/:id/attachments` | `purchase.view` | — | 200 `{ items: attachment[] }` | 404 |
| 3 | `GET /purchase/documents/:id/attachments/:attachmentId/content` | `purchase.view` | `?download=0\|1` | 200 file stream (D5) | 404 `PURCHASE_ATTACHMENT_NOT_FOUND` (also for a removed one) |
| 4 | `DELETE /purchase/documents/:id/attachments/:attachmentId` | `purchase.edit`; uploader or `purchase.approve` (D4) | — | 204 | 404; 409 `PURCHASE_ATTACHMENT_LOCKED`; 403 `RBAC_PERMISSION_MISSING { permission: purchase.approve }` when neither rule holds |

## Permission keys

`purchase.view` (#2, #3), `purchase.edit` (#1, #4), `purchase.approve` (#4 for a file someone else uploaded), company scope, admitting assignment; firm users via `ca_firm`. **No key added.**

## Scope: in

Everything under *Files*; the multipart route registered with a per-route body limit of 10 MB.

## Scope: out

OCR or AI extraction of the bill (M7 `/extract/receipt`). Thumbnails or image resizing. Virus scanning (local only). Document vault browsing (M17). Attachments on other modules.

## Data changes

None (table from T-1401).

## Acceptance criteria

1. Upload a JPEG to a draft bill → 201; `GET /purchase/bills/:id` lists it and `attachmentCount: 1`; `GET …/content` returns the bytes with `image/jpeg`, `nosniff`, `sandbox` CSP.
2. Upload a `.pdf`-named text file → 415 and nothing stored (row and file). Upload an 11 MB PDF → 413. A sixth file → 409 `PURCHASE_ATTACHMENT_LIMIT`. The same JPEG again → 409 `PURCHASE_ATTACHMENT_DUPLICATE`.
3. A file name `../../etc/passwd.png` is stored as `passwd.png`; the storage key contains only ids.
4. After the bill posts: upload still works; delete → 409 `PURCHASE_ATTACHMENT_LOCKED`. On a draft: the uploader deletes their own → 204; `demo-data-entry-operator` deleting a file uploaded by someone else → 403; `demo-ca-manager` (approve) may.
5. A user of company B requesting company A's attachment id with B's `X-Company-Id` → 404.
6. A submitted bill: the firm reviewer adds an attachment without the document's `version` changing and without a review event.
7. Seed: none required; the live check uploads files by curl. (T-1411/T-1412 add UI checks.)
8. lint, typecheck, build pass.

## Verification (tests paused)

curl script `scripts/dev/purchase-attachments.sh` (scratch stack with its own `FILE_STORAGE_ROOT` under `/tmp`) for AC 1–6; `ls` the storage root for AC 2–3. `test-engineer` later: signature sniffing table, limits, permission rows, tenant isolation, rollback cleanup.
