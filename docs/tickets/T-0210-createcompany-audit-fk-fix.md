# T-0210 — Fix `createCompany` audit-write FK violation (P0 regression)

**Phase:** 2 · **Depends on:** T-0202, T-0206 · **Owner:** backend-dev

## Goal

`POST /companies` currently 500s on every call. `createCompany` (`Backend/api/src/modules/tenancy/tenancy.service.ts`) inserts the new company on the request's own transaction (open until `onResponse`), then calls `auditWriter.record()` (`Backend/api/src/modules/audit/audit.service.ts`), which opens a **separate** pooled connection and inserts an `audit_log` row referencing the new company's id — a row that connection cannot see yet, since the inserting transaction hasn't committed. The FK constraint `audit_log_company_id_companies_id_fk` rejects it immediately.

Found by `test-engineer` while writing T-0209's audit tests, reproduced two ways (full HTTP request through a real app instance, and a direct service call on a real, never-rolled-back transaction) — confirmed real, not a test-harness artifact.

## Scope — in

- Fix `createCompany` to write its audit entry the same way T-0209's new mutations already do correctly: via the request-transaction-bound writer (`recordOn`, not `auditWriter.record()`), so the audit insert lands inside the same transaction as the company insert and sees the row.
- **Sweep the codebase for the same bug shape elsewhere**: grep every `auditWriter.record(` call site and check whether any of them reference an entity inserted earlier in the *same* request but not yet committed to the database. Fix any other occurrence found the same way. (T-0209's own new mutations were checked by `test-engineer` and confirmed safe — they already use `recordOn`.)
- Reproduce the bug first (confirm it exists on current `main`-equivalent working tree), then confirm the fix closes it, via both the HTTP path and a direct service call — the same two reproductions `test-engineer` used.

## Scope — out

- Any other audit-durability question already logged in `docs/open-questions.md` or `PROGRESS.md` (e.g. `COMPANY_UPDATED`'s separate-connection durability mismatch, which is a different problem — a rollback leaving an orphaned audit row, not an FK violation — already flagged, not this ticket).
- Any change to the audit table schema or the insert-only guarantee.

## Acceptance criteria

1. `POST /companies` succeeds end-to-end (200/201, not 500) through the real HTTP path, for a role that holds the permission.
2. The created company has exactly one matching `COMPANY_CREATED` audit row, with the correct company id, acting user, and no secret in `summary`.
3. A direct service-level reproduction (not rolled back, mirroring how the bug was originally proven) confirms no FK violation.
4. The sweep for other occurrences of the same bug shape is documented in the PR/report, whether or not it found anything else.
5. Full backend test suite (703 tests as of T-0209/T-0207 landing) stays green, plus a new regression test locking this fix in place so a future refactor can't reintroduce it silently.

## Tests

A new integration test asserting `POST /companies` succeeds and writes exactly one correctly-shaped audit row — this is the regression test that would have caught this bug originally.
