# T-1802: Client requests: files on a request (upload with a reply, list, download, remove own file)

**Module:** M42 Client portal experience (M17-lite) · **Build step:** 18
**Depends on:** **T-1801 merged** (tables, service, side rules). T-1406 (purchase attachments: the streaming upload pattern to copy), T-0402 (statement upload: spreadsheet sniffing). Migration number: next free after T-1801's.
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `Backend/api/src/db/migrations/00NN_client_request_files.sql` + `.down.sql`; `db/schema/client-requests.ts` (additive table); `modules/client-requests/{client-requests.files.routes,client-requests.files.controller,client-requests.files.service,client-requests.files.repository}.ts`; `client-requests.routes.ts` (register the sub-plugin); `client-requests.service.ts` (detail view fills `files`; `file_count` maintenance); `lib/file-signature.ts` (additive: `sniffSpreadsheetOrCsv(head, fileName)` if no shared helper exists — otherwise import the statement module's existing check through a lib export, never a cross-module import); `packages/shared/src/client-portal/requests.ts` (additive); error reasons and audit actions (additive, en + hi, both portals; re-read first).
**Followed by:** T-1811 (web).
**PO defaults this ticket builds on:** T-1801 D2–D8, Q-PROC-05 A / **Q-FU-03 A** (the 30-day purge covers only the three file kinds it names). **BIG, built on recommendation:** **Q-CP-02** (files removed from a request are kept, not purged). This ticket adds Q-CP-02 to `docs/big-decisions.md`.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks listed below.

## Goal

Let the client answer "please upload the September HDFC statement" by attaching the file to their reply, and let the firm download it, all inside the request, stored on local disk under `FILE_STORAGE_ROOT` like every other upload.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Files belong to a message**: the upload route creates one `message` row with an optional body (a message carrying files may have no text; see Data changes) and its 1–5 files in one multipart request. Same turn handover as a reply (T-1801 D2). Practice side may attach to an internal note; such files are internal too. | One action for "here are the files"; the thread shows who sent what, when. |
| D2 | **Accepted types**: PDF, JPEG, PNG, WebP (via `sniffPdfOrImage`), XLSX and XLS (zip/OLE signature + extension), CSV (UTF-8 text, extension `.csv`). Declared content type must agree with the sniffed type (`415 CLIENT_REQUEST_FILE_TYPE_UNSUPPORTED` otherwise). | What clients send accountants: statements, bills, registers. |
| D3 | **Limits**: 10 MB per file (enforced while streaming, `FileTooLargeError` → `413 CLIENT_REQUEST_FILE_TOO_LARGE { maxBytes }`), 5 files per message, 25 live files per request (`409 CLIENT_REQUEST_FILE_LIMIT { max }`), empty file → `422 CLIENT_REQUEST_FILE_EMPTY`. Duplicate content (same sha256) already live on the same request → `409 CLIENT_REQUEST_FILE_DUPLICATE { fileName, uploadedAt }`. | Same order of limits as purchase attachments; protects local disk. |
| D4 | **Storage key**: `client-requests/<companyId>/<requestId>/<fileId>` (no user-supplied name in the key); original file name kept in the row (sanitised: path separators and control characters stripped, ≤ 200 chars). Write `.part` then rename (`writeStreamToStorage`). On a DB failure after the write, the file is removed in the catch. | `lib/file-storage.ts` contract; no path traversal. |
| D5 | **Who may upload**: anyone who may reply (T-1801 D4: `tasks.edit`, request `open`). Practice may also upload to a `document` request on the client's behalf (e.g. received by email). | Follows the reply rule; no new rule. |
| D6 | **Download**: `GET …/files/:fileId/content` streams with `Content-Disposition: attachment; filename*=UTF-8''…` (`?inline=1` allowed for PDF and images only), `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`. Same visibility as the message (internal files never to client side). | Safe serving of user-uploaded content. |
| D7 | **Remove**: only the uploader, only while the request is `open`, only within 24 hours of upload → soft delete (`deleted_at`, `deleted_by`); the message keeps a "file removed" marker in the view. Others → `403 CLIENT_REQUEST_FILE_NOT_OWNER`; later → `409 CLIENT_REQUEST_FILE_LOCKED`. | Undo a wrong upload without letting history be rewritten. |
| D8 | **Q-CP-02 (BIG, built on recommendation A)**: removed request files are **kept on disk** (the bytes are not purged). Isolated: the purge worker's kind list (`file-retention.worker.ts`) is **not** changed; option B is a one-line addition of `client_request_file` there plus `file_purged_at` handling, which this table already has. | Irreversible deletion stays exactly as the PO approved under Q-FU-03; nothing new is deleted until decided. |
| D9 | **Audit**: `CLIENT_REQUEST_FILE_ADDED`, `CLIENT_REQUEST_FILE_REMOVED` (entity `client_request_file`; summary = request ref, file name, size, content type; never content). | As purchase attachments. |

## Scope: in

1. Table, RLS (company policy, forced), relaxing the message body CHECK for file-carrying messages.
2. Endpoints #1–#4; `files` in `clientRequestMessageView` (`{ id, fileName, contentType, sizeBytes, uploadedBy: reviewActor, createdAt, removed: boolean }`), `file_count` on the request kept in step (live files visible to client side).
3. Shared: `CLIENT_REQUEST_FILE_MAX_BYTES`, `CLIENT_REQUEST_FILES_PER_MESSAGE = 5`, `CLIENT_REQUEST_FILES_PER_REQUEST = 25`, `CLIENT_REQUEST_FILE_TYPES` (extensions + MIME list the web uses for the picker), `clientRequestFileView`, `clientRequestFileParams`.
4. Error reasons (en + hi, both portals): `CLIENT_REQUEST_FILE_NOT_FOUND` 404; `CLIENT_REQUEST_FILE_TYPE_UNSUPPORTED` 415 `{ fileName }`; `CLIENT_REQUEST_FILE_TOO_LARGE` 413 `{ maxBytes }`; `CLIENT_REQUEST_FILE_EMPTY` 422; `CLIENT_REQUEST_FILE_LIMIT` 409 `{ max }`; `CLIENT_REQUEST_FILE_DUPLICATE` 409 `{ fileName, uploadedAt }`; `CLIENT_REQUEST_FILE_NOT_OWNER` 403; `CLIENT_REQUEST_FILE_LOCKED` 409; `CLIENT_REQUEST_MULTIPART_INVALID` 400 (no file part, fields after files, more than 5 files).
5. `DECISIONS.md` `## T-1802` lines; Q-CP-02 in `docs/big-decisions.md`.

## Scope: out

Turning a file into a purchase bill, expense or statement upload (M17 full / later). Virus scanning (local only; future infra). Previews/thumbnails (web uses inline PDF/image only). Purge of removed files (Q-CP-02 B). A company-wide document vault screen (M17 full).

## Data changes

`00NN_client_request_files.sql`:

```
ALTER TABLE client_request_messages DROP CONSTRAINT <the kind/body check>;
ALTER TABLE client_request_messages ADD COLUMN has_files boolean NOT NULL DEFAULT false;
ALTER TABLE client_request_messages ADD CONSTRAINT client_request_messages_body_chk
  CHECK (kind = 'event' OR body IS NOT NULL OR has_files);

CREATE TABLE client_request_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  request_id uuid NOT NULL,
  message_id uuid NOT NULL,
  FOREIGN KEY (company_id, request_id) REFERENCES client_requests (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, message_id) REFERENCES client_request_messages (company_id, id) ON DELETE RESTRICT,
  storage_key text NOT NULL UNIQUE,
  file_name text NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 200),
  content_type text NOT NULL,
  size_bytes integer NOT NULL CHECK (size_bytes > 0),
  sha256 char(64) NOT NULL,
  uploaded_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz, deleted_by uuid REFERENCES users(id),
  file_purged_at timestamptz
);
CREATE INDEX client_request_files_request_idx ON client_request_files (company_id, request_id) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX client_request_files_dup_idx ON client_request_files (company_id, request_id, sha256) WHERE deleted_at IS NULL;
```

The `has_files` flag is set in the same transaction as the file rows. The append-only trigger from T-1801 must still refuse UPDATE on messages: set `has_files` **in the INSERT** (the service knows the file count before inserting the message; it streams files to `.part` keys first, then inserts the message with `has_files = true` and the file rows, then renames). RLS forced, company policy. `.down.sql` reverses (drops the table, restores the original CHECK, drops the column).

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

| # | Method, path | Declared key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `POST /client-requests/:id/files` | `tasks.edit` | multipart: optional text fields `body` (≤4,000), `visibility` (`shared`/`internal`), **then** 1–5 `file` parts | 201 `clientRequestDetailView` | 400 `CLIENT_REQUEST_MULTIPART_INVALID`; 403; 404; 409 `CLIENT_REQUEST_STATE_INVALID`, `_FILE_LIMIT`, `_FILE_DUPLICATE`; 413; 415; 422 `_FILE_EMPTY` |
| 2 | `GET /client-requests/:id/files` | `tasks.view` | — | 200 `clientRequestFileView[]` (live and removed, visibility-filtered) | 404 |
| 3 | `GET /client-requests/:id/files/:fileId/content` | `tasks.view` | `?inline=1` | 200 stream | 404 `CLIENT_REQUEST_FILE_NOT_FOUND` (also for removed files' bytes) |
| 4 | `DELETE /client-requests/:id/files/:fileId` | `tasks.edit` | — | 204 | 403 `_FILE_NOT_OWNER`; 404; 409 `_FILE_LOCKED`, `CLIENT_REQUEST_STATE_INVALID` |

All file routes apply T-1801 D6 (link visibility) and side visibility (internal message files never to client side → 404).

## Permission keys

| Key | Scope | Used by |
|---|---|---|
| `tasks.edit` | company | #1, #4 |
| `tasks.view` | company | #2, #3 |

No key added. No grant changed.

## Acceptance criteria

1. As `demo-business-owner` on an open `document` request from T-1801: #1 with body "Statement attached" and one PDF + one XLSX → 201; the thread shows one message with two files; `waitingOn: practice`; `fileCount: 2`; files exist under `${FILE_STORAGE_ROOT}/client-requests/<companyId>/<requestId>/` with no `.part` left.
2. As the CA staff user: #3 downloads both byte-identical (`sha256sum` matches); `Content-Disposition: attachment`, `nosniff`, `no-store` present; `?inline=1` on the XLSX still returns `attachment`.
3. A `.exe` renamed to `.pdf` → 415; an 11 MB PDF → 413 and no file or `.part` left behind; the same PDF again → 409 `CLIENT_REQUEST_FILE_DUPLICATE`; six files in one request → 400; a 26th live file → 409 `_FILE_LIMIT`.
4. Practice internal note with a file: the client's #2/#3 → not listed / 404.
5. #4 by the uploader within 24 h → 204, view shows `removed: true`, bytes still on disk (Q-CP-02 A), `fileCount` decremented; #4 by another user → 403; after the request is resolved → 409.
6. Company B's header: #2/#3 on Company A's request → 404; RLS blocks direct `psql` reads across companies.
7. `audit_log` has `client_request.file_added` / `.file_removed` with no content; the API log has no file content or message body.
8. lint, typecheck, build, `i18n:check` pass; `DECISIONS.md` `## T-1802`; Q-CP-02 in `docs/big-decisions.md`.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl (`-F` multipart) + psql + `ls`/`sha256sum` on your own scratch stack for AC 1–7; stop only your own processes by PID. `test-engineer` later: sniffing table, limits, cleanup on failure, visibility, duplicate index.
