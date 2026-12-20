# T-0206 — Audit log

**Phase:** 2 · **Depends on:** T-0202 · **Owner:** backend-dev

## Scope — in

- `audit` module: an insert-only writer plus a read endpoint with filters.
- `audit.plugin.ts`: records the actor, scope, action, entity, before/after summary and request id.
- Every auth event, role change, assignment change and session revocation writes an entry.

## Acceptance criteria

1. There is no code path that updates or deletes an audit row, and the database rejects both.
2. Every entry names actor, scope, action, entity and timestamp.
3. Reading the audit log requires `audit.view` and is company-scoped.
4. No secret, token or password ever reaches an audit entry.

## Tests

Insert-only enforcement at the database level; entries written for each event class; permission enforcement; no secrets in payloads.
