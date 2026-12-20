# T-1004 — Bulk approve within one company: explicit confirmation, one savepoint per document, per-document results, idempotent

**Module:** M40 Review pipeline · **Build step:** 10
**Depends on:** T-1001, T-1002, T-1003 merged (same module files).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Followed by:** T-1102 (the practice inbox drives this endpoint once per company), T-1103.
**PO defaults this ticket builds on:** Q-REV-09 A (bulk approve only documents with no validation warnings; each posts on its own; a confirm dialog shows count and total), HANDOFF §9.4 (explicit confirmation), §6.5 (idempotency keys), T-1001 D5–D8 (authority and same-transaction posting).

> **Tests are paused.** Verification means lint, typecheck, build and the live checks below.

## Goal

A reviewer selects many clean submitted documents in one company, confirms "Approve 37 documents totalling ₹4,12,550.00", and each one is checked and posted on its own: the ones that can post do, the ones that cannot are reported with the reason, and nothing posts that the reviewer did not see. Retrying the same request never posts twice.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Scope is one company per request** (`X-Company-Id`). The cross-client inbox (T-1102) groups its selection by company and calls this endpoint once per company. A firm-scope bulk endpoint would have to switch the RLS session between companies inside one transaction; the deferred balance trigger already needed a fix for exactly that pattern (T-0801 reviewer finding). One company per request keeps every approval in an ordinary admitted company session. | Safety over a single round trip. |
| D2 | **One savepoint per document, inside the request transaction.** Items are processed in ascending id order (T-1001 D11 lock order). For each: `SAVEPOINT`, run exactly the single-approve path (authority, maker-checker, version, `validate`, `onApproved`), then `RELEASE`; on any `AppError`, `ROLLBACK TO SAVEPOINT` and record the failure; non-`AppError` exceptions abort the whole request (500, nothing committed). The request commits once at the end (T-0604 commit-before-response). **Deviation, stated:** Q-REV-09 A says "each one posts in its own transaction"; a savepoint gives the same per-document isolation of failures, while the successful ones commit together. If that final COMMIT fails, nothing is approved and the response is the 500 (never a false success). | Per-document results without a second connection or session switching. |
| D3 | **Clean documents only (Q-REV-09 A).** An item whose fresh `validate` returns any warning is **skipped** (`outcome: 'skipped', reason: 'REVIEW_BULK_HAS_WARNINGS'`), not approved; blocking issues → `failed` with the wrapped reason. The list's `warningCodes` (computed at submit/edit) is only a hint for the UI. | The PO's rule; warnings are re-evaluated at approval time. |
| D4 | **Confirmation contract.** Body: `items: [{ id, expectedVersion }]` (1–100, unique ids), `confirmed: true`, `expected: { count, totalAmount }`. Before any approval, the server sums `review_items.amount` of the listed ids that exist in this company and compares count and total → mismatch `409 REVIEW_BULK_SELECTION_CHANGED { changed: 'count' | 'total' }`, nothing done. Per-item `expectedVersion` then pins each document's content (every edit bumps it). | §9.4: what posts is what was confirmed (the T-0803 lesson: count and total alone are not enough, so versions pin content). |
| D5 | **Idempotency.** `Idempotency-Key` header required. `review_bulk_runs (company_id, idempotency_key, request_hash, result, created_by, created_at)`: a replay with the same key and body returns the stored result (200) without re-running; the same key with a different body → `409 REVIEW_IDEMPOTENCY_MISMATCH`. The run row is written in the same transaction, so a rolled-back run leaves no row and can be retried. | HANDOFF §6.5; network retries from the inbox are expected. |
| D6 | **Result per document**, in request order: `{ id, outcome: 'approved' | 'failed' | 'skipped', reason?, params?, voucher?: { id, number }, version? }`, plus totals `{ approved: { count, totalAmount }, failed: count, skipped: count }`. One `REVIEW_BULK_APPROVED` audit entry for the run (counts, totals, first/last voucher numbers) in addition to each item's own `REVIEW_APPROVED`. Hooks fire per approved item after commit. | The reviewer sees exactly what happened to each document. |

## Scope — in

1. Migration `0020_review_bulk_runs` (renumber at merge if T-1003 added 0020) + `.down.sql`; Drizzle schema.
2. `review.bulk.service.ts`; route and controller; shared schemas `bulkApproveBody`, `bulkApproveResult`.
3. Reasons: `REVIEW_BULK_SELECTION_CHANGED` (409, `{ changed }`), `REVIEW_BULK_TOO_MANY` (400, `{ max: 100 }`), `REVIEW_BULK_HAS_WARNINGS` (outcome reason only), `REVIEW_IDEMPOTENCY_MISMATCH` (409), `REVIEW_IDEMPOTENCY_KEY_REQUIRED` (400).

## Scope — out

- Bulk reject or bulk return (not asked for; one comment per document is the point of a return).
- Cross-company requests (D1). Web (T-1102, T-1103).

## Data changes — migration `0020_review_bulk_runs` (reversible)

```sql
CREATE TABLE review_bulk_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  idempotency_key text NOT NULL CHECK (char_length(idempotency_key) BETWEEN 8 AND 100),
  request_hash char(64) NOT NULL,
  item_count integer NOT NULL,
  approved_count integer NOT NULL,
  result jsonb NOT NULL,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, idempotency_key)
);
```
RLS enabled and forced, company pattern; `REVOKE UPDATE, DELETE ... FROM books_app`.

## Endpoint

| Method, path | Permission | Request | 2xx | Errors |
|---|---|---|---|---|
| `POST /api/v1/review/items/bulk-approve` | route `company.view`; per item the T-1001 #4 rules (dynamic `<module>.approve`, reviewer, not the submitter) | header `Idempotency-Key`; `{ items: [{ id, expectedVersion }], confirmed: true, expected: { count, totalAmount } }` | 200 `bulkApproveResult` (also on replay) | 400 `REVIEW_NOT_CONFIRMED`, `REVIEW_BULK_TOO_MANY`, `REVIEW_IDEMPOTENCY_KEY_REQUIRED`; 409 `REVIEW_BULK_SELECTION_CHANGED`, `REVIEW_IDEMPOTENCY_MISMATCH`. Per-item authority, version and validation failures are **results**, not request errors. |

## Permission keys used

As T-1001 #4 per item. **No key added.**

## Acceptance criteria

1. `demo-ca-manager` bulk-approves Company A's three seeded submitted items with the right `expected`: the two clean ones → `approved` with consecutive voucher numbers; the one with `JOURNAL_TOUCHES_CASH_BANK` → `skipped, REVIEW_BULK_HAS_WARNINGS`; totals match.
2. Same request, same key → identical stored result, no new vouchers; same key, different body → 409 `REVIEW_IDEMPOTENCY_MISMATCH`.
3. `expected.totalAmount` off by ₹0.01 → 409 `REVIEW_BULK_SELECTION_CHANGED { changed: 'total' }`, nothing approved, series counters unchanged.
4. One item with a stale `expectedVersion` and one dated in a locked period among five clean ones → three `approved`, one `failed REVIEW_VERSION_CONFLICT`, one `failed ACCOUNTING_PERIOD_LOCKED`; the failed ones stay `submitted`; the locked one consumed no number.
5. An item the caller submitted themselves is `failed REVIEW_SELF_APPROVAL_FORBIDDEN`; `demo-ca-staff` gets every item `failed RBAC_PERMISSION_MISSING` (the request itself is 200).
6. A forced exception after the third item (scratch build, reverted) → 500, zero items approved, no `review_bulk_runs` row; retrying with the same key then succeeds.
7. 100 clean items approve in under 5 s locally; 101 → 400 `REVIEW_BULK_TOO_MANY`.
8. Two overlapping bulk runs by two managers started together → every item approved at most once; the loser's overlapping items report `REVIEW_VERSION_CONFLICT` or `REVIEW_STATE_INVALID`.
9. `pnpm lint`, `pnpm typecheck`, `pnpm build` green.

## Verification (tests paused)

`curl` script on the scratch stack after `pnpm db:seed` plus a scratch-only seed of 100 clean submitted journals in Company A; `psql` for vouchers, counters and the run row. `reviewer` re-runs AC 3, 4, 6 and 8.

## Tests — DEFERRED

`test-engineer`: savepoint isolation per failure kind; selection guard; idempotency; concurrency; audit and hook counts.
