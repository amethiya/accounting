# T-0803 — Statement posting: assigned statement rows become payment and receipt vouchers, with explicit confirmation and idempotency

**Module:** M2 Bank Statement Engine (posting half) on M3 Accounting · **Build step:** 08
**Depends on:** T-0801 merged (`postVoucher`, `voidVoucher`, source registry). T-0802 is **not** required (no accounting route is used), but the live check of AC 11 needs it.
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Followed by:** T-0804 (rows settled to a ledger), T-0807 (web).
**PO defaults this ticket builds on:** Q-ACC-12 A (one voucher per row, linked by a group id), Q-ACC-14 A (extracted amounts are never edited), Q-REV-14 A (the practice posts statement rows directly; M40 hook in D9), T-0602 R3 (`statement.approve` = post), HANDOFF §9.4 (nothing posts without explicit confirmation), §6.2 (`voucher_id` stays null until posted).

> **Tests are paused.** Verification means lint, typecheck, build and the live checks below.

## Goal

After a CA has assigned statement rows to parties, they select rows (by hand or "everything matching this filter"), see exactly what will post (how many payments and receipts, the totals, the date range, and which rows cannot post and why), confirm, and every eligible row becomes its own voucher in the books: a debit row (money out) becomes a **payment** (Dr the party's ledger, Cr the bank ledger), a credit row (money in) becomes a **receipt** (Dr bank, Cr party). The request is all-or-nothing, can be retried safely, and a row can never be posted twice. Posted rows are frozen until they are unposted, which voids their vouchers through the accounting engine.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Preview, then post with the preview's numbers.** `POST /statement/txns/post/preview` returns counts and totals. `POST /statement/txns/post` must carry `confirmed: true` and `expected: { count, totalDebit, totalCredit }`; if the server's eligible set differs → `409 STATEMENT_SELECTION_CHANGED`, nothing written. | §9.4: what posts is exactly what the user saw. Same pattern as T-0403's `expectedCount`. |
| D2 | **All-or-nothing in the request transaction.** Rows are locked in `ORDER BY t.id FOR UPDATE` (the T-0403 lock clause), re-checked, and posted in `txn_date, seq` order so numbers rise with dates. Any engine error (locked period, inactive ledger) aborts the whole request, with the first failing row's id in `params.txnId`. Maximum 2,000 rows per request (`STATEMENT_POST_TOO_MANY`). | A partial batch is hard to reason about and to retry. 2,000 rows keeps a request well under a few seconds. |
| D3 | **Eligibility** (a row posts only if all hold): its upload is `parsed` and visible (`VISIBLE_TXNS`); it is assigned; its statement party is `active` and linked to a Masters party whose control ledger is active (T-0804 adds the ledger-settled case); `duplicate_of_txn_id IS NULL`; `voucher_id IS NULL`; its bank account has an active ledger; its date is ≥ `books_start_date` and > `locked_through`. **Flagged rows** (balance mismatch or low confidence) are eligible only when the request says `includeFlagged: true`. Ineligible rows in the selection are **skipped and reported**, not fatal, so "post everything assigned in April" works with a few unassigned rows in it. | Q-ACC-14 A: a misread row is fixed by re-upload, so posting a flagged row must be a conscious choice. Skipping ineligible rows matches how the user selects. |
| D4 | **Voucher shape** per row: `type` payment (debit row) or receipt (credit row); `date = txn_date`; `narration = narration` (cut to 1,000); `reference = reference`; two lines for the amount; `source = { module: 'statement', type: 'statement_txn', id: txn.id, groupId: statement_party_id }` (Q-ACC-12 A); numbering from `voucher.payment` / `voucher.receipt`. The statement module registers `statement_txn` with the source registry (T-0801 D13). | One row = one voucher keeps drill-down and BRS exact (HANDOFF §13.7). |
| D5 | **Idempotency at two levels.** (a) `Idempotency-Key` header (required) stored in `statement_post_batches` with the request hash and the result; a replay returns the stored result with 200; a different body → 409. (b) Per row: `vouchers_live_source_key` (T-0801) and `statement_txns.voucher_id` make a second post of the same row impossible even with a new key. | HANDOFF §6.5. |
| D6 | **Permissions:** route `statement.approve` (T-0602 R3: "group & post"), plus a secondary `accounting.create` checked in the service against the request's permission set (T-0403's `masters.create` pattern). Unpost: `statement.approve` plus `accounting.delete`. | Posting writes books; unposting voids them. CA Staff can post (they hold both) and cannot unpost (no `accounting.delete`, Q-ROLE-09 A). |
| D7 | **Posted rows are frozen.** Assign, unassign, side override and clear-duplicate on a posted row → `409 STATEMENT_TXN_POSTED`. Discarding an upload with posted rows → `409 STATEMENT_UPLOAD_HAS_POSTED`. Re-linking, unlinking or merging a statement party that has posted rows → `409 STATEMENT_PARTY_HAS_POSTED`. | A posted voucher must keep matching its source row. Unpost first. |
| D8 | **Unpost** voids each row's voucher with `voidVoucher(ctx, id, { reason, viaSourceModule: 'statement' })` and clears `voucher_id`, `posted_at`, `posted_by`, `post_batch_id`. It takes the same selection and `expectedCount`. A voucher in a locked period cannot be voided, so its row cannot be unposted (`ACCOUNTING_PERIOD_LOCKED`). | One void path (T-0801). The voucher keeps its number as cancelled. |
| D9 | **M40 hook:** `assertStatementPostingAllowed(ctx)` is called first and is a no-op now. When M40 adds review policies, it will refuse callers admitted `via = company` while the company's policy is `practice` (Q-REV-14 A: the client only submits the upload). | One call site for the future rule. |

## Scope — in

**Step 0 (merge first):** `packages/shared/src/statement/posting.ts` (exported): `postPreviewBody`, `postPreview`, `postTxnsBody`, `postResult`, `unpostTxnsBody`, `unpostResult`; the txn response and filter additions below; the new reasons.

1. Migration `0014_statement_posting` + `.down.sql`; Drizzle `statement.ts` updated.
2. `statement.posting.service.ts`, `statement.posting.repository.ts`; routes and controller additions; `statement.service.ts` registers the source type at module load.
3. Guards D7 in the existing review, uploads and parties services.
4. `statementTxnFilter` gains `posting: 'unposted' | 'posted' | 'all'` (default `all`, so existing callers see no change); `statementTxnResponse` gains `voucher: { id, number, type } | null` and `postedAt`. The list summary gains `postedCount`.
5. Audit: `STATEMENT_TXNS_POSTED` (entity `statement_post_batch`; summary count, totals, payment/receipt counts, first and last number, `includeFlagged`) and `STATEMENT_TXNS_UNPOSTED` (count, reason). Each voucher also gets its own `ACCOUNTING_VOUCHER_POSTED` / `_VOIDED` from the engine.
6. Reasons (en + hi in both portals): `STATEMENT_POST_TOO_MANY` (400, `{ max }`), `STATEMENT_POST_NOTHING_ELIGIBLE` (409), `STATEMENT_POST_NOT_CONFIRMED` (400), `STATEMENT_TXN_POSTED` (409), `STATEMENT_UPLOAD_HAS_POSTED` (409, `{ count }`), `STATEMENT_PARTY_HAS_POSTED` (409, `{ count }`), `STATEMENT_POST_ROW_FAILED` (wraps an engine reason; params `{ txnId, reason }`, status of the wrapped reason). `STATEMENT_SELECTION_CHANGED` is reused.
7. Seed: in demo company A, 20 assigned rows across two uploads and one bank account, including two flagged rows, one duplicate and one row dated in the locked period.

## Scope — out
- Settling rows to a ledger instead of a party (T-0804).
- Grouped (consolidated) vouchers (Q-ACC-12 B, not the default).
- Bank reconciliation (M8 BRS), cheque details, bill-wise allocation against invoices (M8/M49).
- GST on statement rows (#49; M12).
- Review-pipeline batches (Q-REV-14 B, not the default).
- Web (T-0807).

## Data changes — migration `0014_statement_posting` (reversible; next free index at merge time)

```sql
CREATE TABLE statement_post_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  idempotency_key text NOT NULL, request_hash char(64) NOT NULL,
  txn_count integer NOT NULL, total_debit numeric(18,2) NOT NULL, total_credit numeric(18,2) NOT NULL,
  result jsonb NOT NULL, created_by uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, idempotency_key), UNIQUE (company_id, id)
);

ALTER TABLE statement_txns
  ADD COLUMN voucher_id uuid,
  ADD COLUMN posted_at timestamptz,
  ADD COLUMN posted_by uuid REFERENCES users(id),
  ADD COLUMN post_batch_id uuid,
  ADD CONSTRAINT statement_txns_voucher_fk FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  ADD CONSTRAINT statement_txns_batch_fk FOREIGN KEY (company_id, post_batch_id) REFERENCES statement_post_batches (company_id, id),
  ADD CONSTRAINT statement_txns_posted_chk CHECK ((voucher_id IS NULL) = (posted_at IS NULL));
CREATE UNIQUE INDEX statement_txns_voucher_key ON statement_txns (voucher_id) WHERE voucher_id IS NOT NULL;
CREATE INDEX statement_txns_company_posted_idx ON statement_txns (company_id, voucher_id);
```

`statement_post_batches`: RLS enabled and forced, `app_is_platform_scope() OR company_id = app_current_company()`; `REVOKE UPDATE, DELETE` from `books_app` (a batch is a record). The down migration drops the columns, constraints, indexes and the table.

## Endpoints (all under `/api/v1/statement`; schemas in `@books/shared/statement`)

`selection` = the existing `txnSelection` (ids, or filter + `expectedCount`).

| # | Method, path | Permission | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `POST /txns/post/preview` | `statement.approve` (+ `accounting.create`, D6) | `{ selection, includeFlagged: boolean }` | `{ eligible: { count, totalDebit, totalCredit, payments: { count, total }, receipts: { count, total }, dateFrom, dateTo }, flagged: { count, includedCount }, skipped: { count, byReason: { reason: 'unassigned'\|'party_unlinked'\|'ledger_inactive'\|'bank_ledger_missing'\|'duplicate'\|'already_posted'\|'before_books_start'\|'period_locked'\|'flagged_excluded', count }[] } }` | 409 `STATEMENT_SELECTION_CHANGED` (filter mode, as T-0403); 400 `STATEMENT_POST_TOO_MANY` |
| 2 | `POST /txns/post` | as #1 | header `Idempotency-Key`; `{ selection, includeFlagged, confirmed: true, expected: { count, totalDebit, totalCredit } }` | 200 `{ batchId, posted: { count, totalDebit, totalCredit, payments, receipts, firstNumber, lastNumber }, skipped: (as #1) }` | 400 `STATEMENT_POST_NOT_CONFIRMED`; 409 `STATEMENT_SELECTION_CHANGED`; 409 `STATEMENT_POST_NOTHING_ELIGIBLE`; `STATEMENT_POST_ROW_FAILED`; 409 `ACCOUNTING_IDEMPOTENCY_MISMATCH`; 400 `REQUEST_IDEMPOTENCY_KEY_REQUIRED` |
| 3 | `POST /txns/unpost` | `statement.approve` + `accounting.delete` (D6) | `{ selection (posted rows), reason (1–500) }` | 200 `{ count, totalDebit, totalCredit }` | 409 `STATEMENT_SELECTION_CHANGED`; 409 `ACCOUNTING_PERIOD_LOCKED` (wrapped with `txnId`) |
| — | `GET /txns`, `GET /txns/:id` | unchanged | `posting?` filter | + `voucher`, `postedAt`; summary + `postedCount` | — |
| — | assign, unassign, side, clear-duplicate, discard, party link / merge | unchanged | — | — | + D7 409s |

## Permission keys used
`statement.approve` (preview, post, unpost), `accounting.create` (secondary for post), `accounting.delete` (secondary for unpost); all against the admitting assignment's set for the company. Holders today (T-0602): post = Super Admin, CA Owner, CA Manager, CA Staff, Business Owner, Accountant/Manager; unpost = the same minus CA Staff. No key added.

## Acceptance criteria
1. Preview on the 20 seeded rows: eligible 16 (or 18 with `includeFlagged`), skipped `duplicate: 1`, `period_locked: 1`, `flagged_excluded: 2`; totals equal a hand sum of the eligible rows (decimal strings).
2. Post with the preview's `expected`: 16 vouchers, payments for debit rows and receipts for credit rows, each with the right two ledgers and amounts, numbers ascending by date, `source_group_id` = the statement party, `statement_txns.voucher_id` set on each.
3. The same request with the same `Idempotency-Key` → the stored result, no new vouchers. A new key for the same rows → `STATEMENT_POST_NOTHING_ELIGIBLE` (all already posted).
4. Changing one row's assignment between preview and post → 409 `STATEMENT_SELECTION_CHANGED`, nothing written.
5. Two concurrent posts of overlapping selections: one 200, one 409; every row has at most one posted voucher (check `vouchers_live_source_key`).
6. Locking the period after preview and then posting a row dated in it → the whole request fails with `STATEMENT_POST_ROW_FAILED { reason: ACCOUNTING_PERIOD_LOCKED, txnId }`, zero vouchers written, the series counters unchanged.
7. Assign, unassign, side override or clear-duplicate on a posted row → 409 `STATEMENT_TXN_POSTED`; discarding its upload → 409 `STATEMENT_UPLOAD_HAS_POSTED`; unlinking its party → 409 `STATEMENT_PARTY_HAS_POSTED`.
8. Unpost 3 rows: their vouchers become `voided` (number kept, out of the trial balance), the rows are postable again; posting them again creates new vouchers with new numbers.
9. `demo-ca-staff` can preview and post, and gets 403 on unpost. `demo-article-intern` gets 403 on all three. `demo-data-entry-operator` gets 403 (no `statement.approve`).
10. Company B cannot post A's rows (ids → counted as not found, `STATEMENT_SELECTION_CHANGED` in ids mode with mismatched count, never a 500).
11. After posting, `GET /accounting/trial-balance` (T-0802) for the range is `balanced: true`; the bank ledger's statement shows one line per posted row; voiding one of these vouchers through `POST /accounting/vouchers/:id/void` → 409 `ACCOUNTING_VOUCHER_OWNED_BY_SOURCE { module: 'statement' }`.
12. A 2,001-row selection → 400 `STATEMENT_POST_TOO_MANY`. Posting 2,000 rows completes in under 10 s locally.
13. `pnpm lint`, `pnpm typecheck`, `pnpm build` green for `@books/backend`, `@books/shared`, both portals.

## Verification (tests paused)
`pnpm db:migrate && pnpm db:seed`; `curl` script in the scratchpad (AC 1–12) with users nobody is signed into in a browser; `psql` to inspect vouchers and lines. `reviewer` re-runs AC 2, 4, 5 and 6.

## Tests — DEFERRED (`reviewer` does not gate on this section)
`test-engineer`: eligibility table (every skip reason); preview/post agreement; idempotency both levels; concurrency; all-or-nothing on an engine failure; D7 guards; unpost and repost; role matrix for the three routes; cross-tenant.

## Amendment to D1 (orchestrator, 2026-10-22, after `reviewer` REJECT)
Matching count and totals is not enough. Re-assigning a row to another party, or re-linking a statement party to another Masters party, leaves both unchanged, so a post could land on a ledger the user never saw (§9.4). **The preview now returns `eligible.selectionToken`:** a sha256 over the eligible rows sorted by id, each as `(id, assignedPartyId, partyLedgerId, bankLedgerId, debit, credit, txnDate, side)`. **Post requires `expected.selectionToken`.** Any difference returns 409 `STATEMENT_SELECTION_CHANGED` with nothing written. The token is computed on the server, and the client treats it as opaque. When only totals or ledgers differ while the count matches, the 409 should say so: add `params.changed: 'count' | 'totals' | 'rows'` (or a distinct reason) so the UI doesn't show "expected 16, found 16".
