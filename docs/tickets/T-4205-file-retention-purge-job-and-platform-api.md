# T-4205: Uploaded-file retention — 30-day purge of discarded and removed files, and the platform retention API (Q-PROC-05 A)

**Module:** FOLLOWUP · **Build step:** 42 · **Portal:** API (`Backend/api`, `packages/shared`)
**Depends on:** T-4202 (only for the migration sequence: this ticket's migration is `0029`; both edit the drizzle journal).
**Owner:** `backend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4221 (admin portal page).
**PO decisions this builds on:** Q-PROC-05 **A** (BIG, built-on-default): files kept 8 years; discard hides a file at once and **deletes it after 30 days**; encryption at rest when storage leaves the laptop (not in scope: storage is local). New: **Q-FU-03** (BIG, §12o, recommendation A): the purge deletes the file bytes only; database rows stay as a tombstone with `file_purged_at`; it covers discarded statement uploads, removed expense receipts and removed purchase attachments.

> **Tests are paused.** Verification is lint, typecheck, build, migrate up/down and a live check.

## Goal

The statement engine hides a discarded statement file at once but keeps the bytes forever; removed expense receipts and removed purchase-bill attachments are soft-deleted the same way. Build the recommended retention rule: a daily background job deletes, from file storage, every such file whose discard/removal is more than 30 days old, stamps the row, and records the run. Platform staff can read the policy and recent runs from the admin portal (T-4221). Live files are never touched.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Policy constants** in one place, `Backend/api/src/config/retention.ts`: `FILE_PURGE_AFTER_DAYS = 30`, `BOOKS_RETENTION_YEARS = 8` (informational: nothing is deleted for age), `FILE_PURGE_BATCH = 200`. | Big decision kept in one file. |
| D2 | **Candidates.** `statement_uploads` with `status = 'discarded' AND discarded_at < now() − 30 days AND file_purged_at IS NULL`; `expense_receipts` with `deleted_at < now() − 30 days AND file_purged_at IS NULL`; `purchase_attachments` with `deleted_at < now() − 30 days AND file_purged_at IS NULL`. All three are already guaranteed unposted/draft-only at removal (statement discard refuses posted or assigned rows; receipt removal only unlinked or draft; attachment removal only on drafts). | Safe by construction. |
| D3 | **What is deleted:** the stored file at the row's storage key (`file_key` / `storage_key`) through `lib/file-storage.ts` (a missing file counts as purged). Rows, extracted statement transactions and audit history are **kept**; the row gets `file_purged_at = now()`. Any read that would serve a purged file already 404s (row discarded/deleted); keep it that way. | Q-FU-03 A: least irreversible option that meets the 30-day rule. |
| D4 | **Migration `0029_file_retention.sql`** (+ down): add `file_purged_at timestamptz` to the three tables; partial indexes for the candidate scans (`WHERE file_purged_at IS NULL AND discarded_at IS NOT NULL` / `deleted_at IS NOT NULL`); relax the `expense_receipts` and `purchase_attachments` guard triggers so a removed (final) row may change **only** `file_purged_at` from NULL to a value, once (every other column equal; otherwise the existing exception). Table `file_retention_runs` (platform data, no `company_id`): `id uuid pk`, `started_at`, `finished_at`, `trigger text check in ('schedule','startup')`, `status text check in ('running','ok','failed')`, `statement_files int`, `receipt_files int`, `attachment_files int`, `bytes_freed bigint`, `errors int`, `error_sample text ≤ 500`. RLS enabled and forced with policy `app_is_platform_scope()` (USING and WITH CHECK). | Additive; reversible. |
| D5 | **Job.** New queue `fileRetention` in `jobs/queues.ts` and worker `jobs/workers/file-retention.worker.ts`, started where the other workers start. At start-up: upsert a job scheduler `file-retention-daily` (`0 30 3 * * *`, `Asia/Kolkata`) and add one `startup` run. The run: open a transaction with `tenancyService.openJobPlatformSession`, insert a `running` run row, then per table select candidates in batches of `FILE_PURGE_BATCH` (`FOR UPDATE SKIP LOCKED`), delete each file, stamp `file_purged_at`; commit per batch (a crash leaves at most one batch to redo; deleting a missing file is harmless). Per company affected, write one audit row `FILE_RETENTION_PURGED` (scope company, summary: counts per kind and up to 100 ids). Finish the run row (`ok`, or `failed` with `error_sample`). Only one run at a time (BullMQ concurrency 1 plus `pg_try_advisory_lock` on a fixed key; a second run exits immediately). | Daily, idempotent, auditable. |
| D6 | **Platform API.** `GET /api/v1/platform/retention` → `retentionOverview` (shared, new `packages/shared/src/platform/retention.ts`, exported via a new `platform` barrel): `{ policy: { purgeAfterDays, booksRetentionYears }, pending: { statementFiles, receiptFiles, attachmentFiles }` (counts due now), `lastRun: run \| null, recentRuns: run[] (10, newest first), nextRunAt: string \| null }`; `run = { id, startedAt, finishedAt, trigger, status, statementFiles, receiptFiles, attachmentFiles, bytesFreed, errors }`. Route config `requiredPermission: 'settings.view'`; the controller additionally requires the request's acting scope to be `platform` (otherwise 403 with the existing scope/permission-denied code the RBAC plugin uses; reuse, do not invent). No run-now endpoint (Platform Admin is "without destructive operations"). | Read-only oversight for the platform team; no new permission key or grant. |
| D7 | **Audit contract**: add `FILE_RETENTION_PURGED`. | Traceability. |

## Scope: in

D1–D7. `DECISIONS.md` lines under `## T-4205`. Append Q-FU-03 to `docs/big-decisions.md` (BIG, built-on-recommendation) and update Q-PROC-05's "Affects" line: "30-day purge built by T-4205".

## Scope: out

Deleting anything for age (8-year rule needs no job yet). Encryption at rest, cloud storage (infrastructure phase). Purging receipts' or uploads' extracted data. Admin web page (T-4221). A manual "run now".

## Data changes

Migration `0029_file_retention` (D4).

## Endpoints

| Method | Path | Response | Errors |
|---|---|---|---|
| GET | `/api/v1/platform/retention` | `retentionOverview` | 401; 403 when the acting scope is not platform or `settings.view` is missing |

## Permission keys

`settings.view` at **platform** scope (held by Super Admin and Platform Admin per the seeded matrix). Company-scoped holders of `settings.view` get 403 (scope check).

## Acceptance criteria

1. Migrate up/down/up clean.
2. Discard a statement upload and remove an unlinked receipt and a draft bill's attachment; set their `discarded_at`/`deleted_at` to 31 days ago by SQL; restart the API (startup run): the three files are gone from `FILE_STORAGE_PATH`, the rows carry `file_purged_at`, a run row says `ok` with counts 1/1/1 and `bytes_freed` > 0, and one `FILE_RETENTION_PURGED` audit row per company exists.
3. A discarded upload 29 days old and every live file are untouched.
4. Running again purges nothing (counts 0) and does not fail on already-purged rows.
5. Changing any other column of a removed receipt by SQL still fails with BKS01; setting `file_purged_at` a second time fails.
6. As the seeded platform admin (admin portal login), `GET /platform/retention` returns the policy, the run and `pending` counts; as `demo-business-owner` it returns 403.
7. Two runs started together: one exits on the advisory lock.
8. lint, typecheck, build pass.

## Verification (tests paused)

lint, typecheck, build; migrations; AC 2–7 on your own scratch stack (unique ports, own `FILE_STORAGE_PATH` under /tmp, own Redis). Stop your processes by PID. Log build-start / build-done.
