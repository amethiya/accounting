# T-0604 — Commit the request transaction before the response is sent (#31)

**Module:** M39 (prerequisite fix; plan step 06) · **Depends on:** nothing · **Must merge before** T-0601 WP-A (both edit `Backend/api/src/plugins/tenancy.plugin.ts`).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.

> **Tests are paused.** Verification means lint, typecheck, build, and the two scratch scripts below.

## Goal

A client that gets a 2xx response can rely on its write being committed. Today `tenancy.plugin.ts` commits the per-request transaction in `onResponse` (line ~203), which Fastify fires **after** the response has gone out. A POST followed immediately by a GET on another connection missed the row in about 5% of tight-loop runs (#31). After this ticket:

- The COMMIT (or ROLLBACK) completes **before** the response is written.
- A COMMIT failure turns into a `500` error envelope, never a success.
- The pooled client is released exactly once on every path, including hijacked replies.

## Decisions taken in this ticket (architect)

| # | Decision | Why |
|---|---|---|
| D1 | Finalise in **`onSend`**. It runs for every non-hijacked reply (JSON, buffer and stream payloads alike) before anything is written to the socket. | `preSerialization` does not run for buffers or streams. `onResponse` is too late. |
| D2 | One idempotent `finalizeRequestTransaction(request, outcome)`, guarded by `request.pgFinalized`. It COMMITs when `request.pgFailed` is not set, else ROLLBACKs, then releases. `onSend` calls it. `onResponse` stays only as a **safety net** for anything not yet finalised (an aborted socket, a hijacked reply): it ROLLBACKs if `pgFailed`, else COMMITs, then releases. | Exactly one release on every path. The rollback rule is unchanged: rollback if and only if `onError` fired. This ticket changes *timing*, not semantics. |
| D3 | **A COMMIT failure in `onSend`** sets `pgFinalized`, releases the client, logs the error, and throws `AppError('INTERNAL')`. Fastify then sends the error envelope. The error reply goes through `onSend` again and the guard makes that a no-op. | The client must never see 2xx for an uncommitted write. |
| D4 | **Hijacked replies (`GET /events`, SSE).** `auth.controller.ts` `streamEvents` calls `finalizeRequestTransaction(request)` **before** `reply.hijack()`. | Today an open SSE stream holds a pooled connection idle-in-transaction for its whole life. The same lifecycle bug, found while reading. |
| D5 | Export the helper from `tenancy.plugin.ts`. It stays the only owner of the per-request client lifecycle. | One place for the transaction lifecycle (HANDOFF §3.1). |

## Scope — in

1. `tenancy.plugin.ts`: D1–D3 and D5. Add `pgFinalized?: boolean` to the `FastifyRequest` augmentation. Update the plugin doc comment, which currently says `onResponse` commits.
2. `auth.controller.ts` `streamEvents`: D4.
3. Audit every route that sends a **lazily produced stream** read from `request.pg` *after* the handler returns. A COMMIT in `onSend` would end that transaction before the stream is consumed. Expected result: none. The T-0404 export builds a buffer, and the upload controller streams the *request* body, not the response. Record what you found in the hand-off. If any such route exists, stop and return it to `architect`.

## Scope — out

- The statement ingest worker's retry for "upload not yet visible" (`statement.ingest.service.ts` `claim`). The job is enqueued *inside* the request transaction, so the worker can still start before COMMIT. That gap narrows after this ticket but does not close. Leave the retry, and do not edit that file (T-0606 owns it). A proper fix is an after-commit hook or an outbox, logged as a follow-up.
- `auditWriter.record()` writes on a separate connection (e.g. `updateCompany`). They already commit independently.

## Data changes · Endpoints · Permission keys

None. No route, contract or key changes.

## Acceptance criteria

1. With `onResponse` no longer doing the commit, the #31 repro script (*Verification*, script 1) shows **0 misses in 500 iterations**. Before the change it shows misses.
2. Script 2: a forced COMMIT failure returns `500` with the standard error envelope (`code: INTERNAL`), and the client is released (pool `idleCount` returns to its prior value).
3. A handler that throws still rolls back. Nothing it wrote is visible afterwards (spot-check one masters create with an injected failure in the scratch app).
4. While an SSE `/events` stream is open, `pg_stat_activity` shows **no** `idle in transaction` backend for that request.
5. Under 200 sequential requests of mixed routes, the pool's `totalCount - idleCount` returns to 0 between requests (no leaked clients).
6. `pnpm lint`, `pnpm typecheck` and `pnpm build` are green for `@books/backend`. Existing Masters and Statement flows work in the web UI (a smoke check of create → list).

## Verification (tests paused): scratch scripts in the scratchpad, not the repo

1. **Read-your-write:** log in as `demo-business-owner`. Loop 500×: `POST /masters/expense-categories` (unique name), then immediately `GET /masters/expense-categories?search=<name>` on a fresh keep-alive-less connection. Count misses.
2. **Commit failure:** build a throwaway Fastify app that registers `auth`, `tenancy` and `error-handler` with one route that runs, on `request.pg`, `CREATE TEMP TABLE t (x int UNIQUE DEFERRABLE INITIALLY DEFERRED); INSERT INTO t VALUES (1), (1);` and returns 200. The COMMIT fails on the deferred unique check. Assert 500 and the envelope.
3. **SSE:** open `curl -N` on `/events` with a bearer token, then query `pg_stat_activity` for `state = 'idle in transaction'`.

## Tests — DEFERRED (paused 2026-09-28; `reviewer` does not gate on this section)

`test-engineer`:
- The read-your-write regression (it un-flakes `tenancy-t0209-audit.test.ts`).
- Commit failure → 500.
- Exactly one release per request (spy on `client.release`).
- The hijacked SSE path releases before streaming.
- `onError` → ROLLBACK is unchanged.
