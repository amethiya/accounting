# T-4202: Settle-on-account foundation — `voucher_settlements` table, shared contracts, voucher change guard

**Module:** FOLLOWUP · **Build step:** 42 · **Portal:** API (`Backend/api`, `packages/shared`)
**Depends on:** nothing in this module. Built on M3 Accounting, M2 Statement posting (T-0803), M8 Banking (T-1601–T-1603, `9bc031f`).
**Owner:** `backend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4203 (the settle-on-account service and routes), T-4205 (takes migration number 0029 after this one).
**PO decisions this builds on:** Q-BNK-03 **A** (BIG, built-on-recommendation: statement-posted and manual receipts/payments stay on account; "a settle-on-account screen" settles them), Q-BNK-11 A (changing allocations of posted money never changes the books; `banking.edit`; posted-change rule), Q-BNK-12 A (refund allocations). New: **Q-FU-01** (BIG, built on recommendation A — see `docs/product-questions.md` §12o).

> **Tests are paused.** Verification is lint, typecheck, build, migrate up/down and a live check.

## Goal

Money that reached a party's ledger outside Banking — rows posted by the bank statement engine (M2), manual receipt/payment vouchers, and manual journals with a party line (for example a kasar write-off, T-4214) — today reduces the party balance but never any invoice's or bill's open balance, so invoices look unpaid in Banking and (later) Outstanding. This ticket lays the foundation for settling those amounts against specific documents **without touching the books**: a settlements table owned by Banking, the shared contracts, a generic guard in Accounting that stops a settled voucher from being voided, reversed or edited, and the public reads Banking needs from Accounting.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Table `voucher_settlements`** (migration `0028_voucher_settlements.sql` + `.down.sql`, journal entry), owned by the banking module: `id uuid pk default gen_random_uuid()`, `company_id uuid not null references companies`, `voucher_id uuid not null`, `party_id uuid not null`, `side text not null check (side in ('credit','debit'))` (the party line's side), `line_no smallint not null check 1..200`, `target_type banking_alloc_target not null`, `target_id uuid not null`, `amount numeric(18,2) not null check (amount > 0)`, `effect banking_alloc_effect not null`, `released_at timestamptz`, `released_by uuid references users`, `release_reason banking_alloc_release`, `check ((released_at is null) = (release_reason is null))`, `created_by uuid not null references users`, `created_at timestamptz not null default now()`, `unique (company_id, id)`, FKs `(company_id, voucher_id) → vouchers`, `(company_id, party_id) → parties`. Indexes: unique live `(voucher_id, target_type, target_id) where released_at is null`; `(company_id, target_type, target_id) where released_at is null`; `(company_id, voucher_id)`. RLS enabled **and forced**, policy identical to `banking_allocations` (`app_is_platform_scope() OR company_id = app_current_company()`, USING and WITH CHECK). Guard trigger (BKS01): amount, voucher, party, target and side are write-once; a released row is final; only `released_*` may change, once. Reuse the existing enums; `release_reason` values used: `reallocated`, `voided`. | Mirrors `banking_allocations` so balance code treats both the same way; no change to existing tables (cheap to drop if Q-FU-01 changes). |
| D2 | **Shared contracts** in a new `packages/shared/src/banking/on-account.ts`, exported from the banking index: `onAccountSourceKind = z.enum(['voucher','banking_document'])`; `onAccountOrigin = z.enum(['statement','manual','banking'])`; `onAccountItem` `{ kind, id (voucher id or banking document id), voucherId, number (string\|null), date, voucherType ('receipt'\|'payment'\|'journal'), origin, partyId, partyName, side ('credit'\|'debit'), amount, settled, unsettled, narration (string\|null), bankingDocType ('receipt'\|'payment'\|null) }` (money as 2-dp strings); `onAccountListQuery` `{ partyId?: uuid, side?: 'credit'\|'debit', origin?: onAccountOrigin, from?, to?, onlyUnsettled?: 'true'\|'false' (default true), page, pageSize ≤ 100 }`; `onAccountListResponse = paginated(onAccountItem)` + `totals: { unsettledCredit, unsettledDebit }`; `voucherSettlementLine` `{ targetType, targetId, number, date, amount, effect, balanceBefore? }`; `voucherSettlementDetail` `{ item: onAccountItem, settlements: voucherSettlementLine[], released: (voucherSettlementLine & { releasedAt, releaseReason })[] (last 50), token: string }`; `putVoucherSettlementsBody` `{ token: string, allocations: { targetType, targetId, amount }[] (0..200) }` strict; `putVoucherSettlementsResponse = voucherSettlementDetail`. Extend `settlementAllocation` (T-1602) **additively**: `source: z.enum(['banking','voucher']).default('banking')`, `voucherId: uuid.nullable().default(null)`, `voucherType: z.enum(['receipt','payment','journal']).nullable().default(null)`; for a voucher settlement `documentId` = the voucher id and `docType` is the closest banking type (`credit` side → `receipt`, `debit` → `payment`), `instrument: 'other'`, `chequeNumber: null`. | One contract file; the payments panel keeps working and can label the new rows. |
| D3 | **Error codes** (catalog + shared list, messages in plain English): `BANKING_VOUCHER_NOT_SETTLEABLE` 422 `{ reason: 'not_posted'\|'voided'\|'reversed'\|'owned_by_document'\|'no_party_line'\|'many_party_lines'\|'wrong_type' }`; `BANKING_SETTLEMENT_EXCEEDS_UNSETTLED` 422 `{ unsettled, requested }`; `BANKING_SETTLEMENT_CHANGED` 409 (stale `token`); `BANKING_VOUCHER_SETTLED` 409 `{ count, numbers: string[] (first 5 target numbers) }` — "This entry is matched to N invoices or bills. Remove the matches first." | Used by T-4203 and by the guard (D4). |
| D4 | **Generic voucher change guard in Accounting.** Add `registerVoucherChangeGuard(guard: (ctx: AccountingCtx, voucherId: string, action: 'void'\|'reverse'\|'edit') => Promise<void>)` in `accounting.sources.ts` (exported through `accounting.service.ts` next to `registerVoucherVoidGuard`). `voidVoucher`, `reverseVoucherTracked` (before creating the reversal) and `editPostedVoucher` run every registered change guard after locking the voucher and before any write. Source-type void guards (`registerVoucherVoidGuard`) keep working unchanged. Banking registers, in its composition file (`banking.routes.ts` or wherever T-1607 registers its statement guard), a guard that throws `BANKING_VOUCHER_SETTLED` when the voucher has live `voucher_settlements` rows. Consequence (intended, Q-FU-09): unposting a statement row whose voucher is settled fails for that row with `BANKING_VOUCHER_SETTLED` through the existing `rowFailed` path; the user removes the matches first. | One rule, enforced where every void/reverse/edit passes; no module imports another's repository. |
| D5 | **Accounting public read** `getVoucherForSettlement(ctx, voucherId, { forUpdate }): Promise<{ id, number, date, voucherType, status, sourceType, sourceId, reversed: boolean, narration, lines: { lineNo, ledgerId, debit, credit }[] } \| null>` in `accounting.service.ts` (current lines only; `forUpdate` takes the same row lock `lockVoucher` uses). And `listSettleableVouchers(ctx, filter: { ledgerIds: string[]; from?; to?; voucherIds?: string[] }): Promise<same shape[]>` returning posted, non-reversed `receipt`/`payment`/`journal` vouchers with `source_type IS NULL OR source_type = 'statement_txn'` that have at least one current line on one of `ledgerIds`. | Banking never reads the vouchers tables directly (HANDOFF §3.1, §9.12). |
| D6 | **Masters public read**: if not already available, `getPartiesByLedgerIds(client, companyId, ledgerIds)` → `{ partyId, ledgerId, name, type }[]` (the inverse of `getPartyPostingTargets`), additive in `masters.service.ts` + parties repository. | Banking must map a voucher's party line to its party. |
| D7 | **Audit actions** added to `common/audit-contract.ts`: `BANKING_VOUCHER_SETTLEMENTS_CHANGED` (summary: voucherId, number, before/after totals, target count). Used by T-4203. | Every settlement change is audited (Q-BNK-11 A). |

## Scope: in

D1–D7. Migration up and down. `DECISIONS.md` lines under `## T-4202`. Append Q-FU-01 and Q-FU-09 to `docs/big-decisions.md` (BIG entries: ID, question, options with "(recommended)" on A, Recommendation, Why it is big, Status `built-on-recommendation`, Affects) copying the wording from `docs/product-questions.md` §12o.

## Scope: out

The settle service, routes, balance integration (T-4203). Web (T-4213). Any change to `banking_allocations` or to how Banking documents allocate. Payment tracking (step 17).

## Data changes

Migration `0028_voucher_settlements` (D1). Reversible down: drop trigger, function, table. No change to existing tables.

## Endpoints

None in this ticket.

## Permission keys

None used directly (the guard runs inside existing accounting/statement routes with their own keys).

## Acceptance criteria

1. `pnpm --filter @books/api db:migrate` applies 0028; the down migration drops it cleanly; up again succeeds.
2. `voucher_settlements` has RLS forced: as a company-scoped session for company B, rows of company A are invisible and an insert with company A's id fails.
3. A direct SQL update of `amount` on a live row fails with BKS01; releasing a row once succeeds; changing a released row fails.
4. With a manually inserted live settlement on a posted manual receipt voucher, `POST /accounting/vouchers/:id/void`, `/reverse` and a posted edit each return 409 `BANKING_VOUCHER_SETTLED`; after releasing the row they succeed (use a scratch DB; revert).
5. A statement row whose voucher has a live settlement: unpost fails with `BANKING_VOUCHER_SETTLED` for that row and nothing is unposted.
6. Shared types compile; `settlementAllocation` still parses an old payload without the new fields (defaults applied).
7. lint, typecheck, build pass for `Backend/api` and `packages/shared`.

## Verification (tests paused)

lint, typecheck, build; migrate up/down/up; AC 2–5 by SQL and HTTP on your own scratch stack (unique ports, `books` superuser for seeding). Stop your processes by PID. Log build-start / build-done.
