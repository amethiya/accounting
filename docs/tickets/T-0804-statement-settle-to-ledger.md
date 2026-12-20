# T-0804 — Statement parties may settle to a ledger instead of a Masters party (Q-ACC-13 A; open questions #50, #53d)

**Module:** M2 Bank Statement Engine on M3 Accounting · **Build step:** 08
**Depends on:** T-0803 merged (posting, eligibility, D7 guards).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Followed by:** T-0807 (web).
**PO defaults this ticket builds on:** Q-ACC-13 A (a statement party may settle to a ledger, amending M2-D16 for non-trade rows), Q-ACC-12 A, Q-ACC-14 A.

> **Tests are paused.** Verification means lint, typecheck, build and the live checks below.

## Goal

Bank charges, interest, salary, rent, cash withdrawals and tax payments are not customers or suppliers. A statement party such as "Bank Charges" or "ATM Cash" can now be settled to a ledger (the seeded *Bank Charges* expense ledger, *Cash*, a salary ledger) instead of being turned into a Masters party. Rows assigned to it post against that ledger. When the ledger is itself cash or bank (a cash withdrawal, a transfer between the company's own accounts), the row posts as a **contra**.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | `statement_parties.ledger_id` (nullable), mutually exclusive with `party_id` (`CHECK (party_id IS NULL OR ledger_id IS NULL)`). "Linked" now means `party_id IS NOT NULL OR ledger_id IS NOT NULL` everywhere T-0403 tested `party_id IS NOT NULL` (assignment precondition, the `linked` filter, the progress indicator). | Q-ACC-13 A. One column, one meaning. |
| D2 | **Allowed settle ledgers:** active ledgers of the company that are **not** a party control ledger (use the Masters-party link for those) and not a GST duty ledger group (`duties_taxes`), whose GST treatment belongs to M12. Bank and cash ledgers are allowed. | Keeps receivables and payables on parties (aging, M49) and keeps GST ledgers out of hand-posted rows (§9.9). |
| D3 | **Voucher type for a ledger-settled row:** cash/bank counter ledger → `contra` (both lines cash/bank, T-0801 D10). Otherwise payment (debit row) or receipt (credit row), as T-0803 D4. A row whose counter ledger **is** its own bank account's ledger is skipped with reason `same_ledger`. | The type follows from the two ledgers, by definition. |
| D4 | **Assign body:** `mastersParty` (T-0403) becomes `link`, a discriminated union adding `{ mode: 'ledger', ledgerId }` to the existing `link` (Masters party) and `create` modes. The old `mastersParty` field name is kept as an accepted alias for one release, so the T-0411 UI keeps working until T-0807 lands. | Additive change for the live Module 2 screen. |
| D5 | **Settle and unsettle endpoints** sit beside the existing Masters-party link: `PUT /statement/parties/:id/ledger { ledgerId | null }`. Switching between a Masters party and a ledger is unlink-then-link, refused while the party has posted rows (T-0803 D7). | The same guard protects both kinds of link. |
| D6 | **Party ledger export (T-0404)** labels a ledger-settled party with the ledger name and kind `ledger`. | The export must show where rows settled. |

## Scope — in
**Step 0 (merge first):** `packages/shared/src/statement/parties.ts`: `linkedLedger: { id, name, groupName } | null` on the party response; `settleLedgerBody`; the assign `link` union (D4); `same_ledger` in the posting skip reasons; new reasons.

1. Migration `0015_statement_settle_ledger` + `.down.sql`: `ALTER TABLE statement_parties ADD COLUMN ledger_id uuid, ADD CONSTRAINT statement_parties_ledger_fk FOREIGN KEY (company_id, ledger_id) REFERENCES ledgers (company_id, id), ADD CONSTRAINT statement_parties_one_link_chk CHECK (party_id IS NULL OR ledger_id IS NULL);` plus an index on `(company_id, ledger_id) WHERE ledger_id IS NOT NULL`.
2. `statement.parties.service.ts` / repository: settle and unsettle; D1 in every "linked" predicate; D2 checks through `mastersService.getPostingLedgers` and the system group keys.
3. `statement.posting.service.ts`: `resolveCounterLedger(txn)` returns the party's control ledger or the settle ledger; D3 type choice and the `same_ledger` skip.
4. `statement.export.*`: D6.
5. Audit: `STATEMENT_PARTY_LEDGER_SETTLED` / `STATEMENT_PARTY_LEDGER_UNSETTLED` (entity `statement_party`, summary ledger id and name).
6. Reasons (en + hi, both portals): `STATEMENT_SETTLE_LEDGER_NOT_ALLOWED` (422, `{ why: 'party_control' | 'duties_taxes' | 'inactive' }`), `STATEMENT_PARTY_ALREADY_LINKED` (409, `{ kind: 'party' | 'ledger' }`).
7. Seed: statement party "Bank Charges" settled to the *Bank Charges* ledger, "ATM Cash" settled to *Cash*, with assigned rows.

## Scope — out
- Categorisation rules and learning memory (PRD §3.3; its own later ticket, open question #38).
- GST on settled rows (#49).
- Web (T-0807).

## Data changes
Migration `0015_statement_settle_ledger` as above (reversible; next free index at merge time). No RLS change (`statement_parties` policy applies).

## Endpoints (under `/api/v1/statement`)

| # | Method, path | Permission | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `PUT /parties/:id/ledger` | `statement.edit` | `{ ledgerId: uuid \| null }` | 200 party (with `linkedLedger`) | 404 party; 422 `STATEMENT_SETTLE_LEDGER_NOT_ALLOWED`; 409 `STATEMENT_PARTY_ALREADY_LINKED` (has a Masters party); 409 `STATEMENT_PARTY_HAS_POSTED` |
| 2 | `POST /txns/assign` (changed) | `statement.edit` (unchanged) | `link?: { mode: 'link', partyId } \| { mode: 'create', partyType, stateCode } \| { mode: 'ledger', ledgerId }` (alias `mastersParty`, D4) | unchanged | + 422 / 409 as #1 for `mode: 'ledger'` |
| 3 | `PATCH /parties/:id/masters-party` (changed) | unchanged | unchanged | unchanged | + 409 `STATEMENT_PARTY_ALREADY_LINKED { kind: 'ledger' }` |
| — | posting preview / post (T-0803) | unchanged | — | + `same_ledger` skip reason; contra counts in `eligible.contras: { count, total }` | — |

## Permission keys used
`statement.edit` (settle, assign). Posting keys are T-0803's. No key added.

## Acceptance criteria
1. Settle "Bank Charges" to the *Bank Charges* ledger; assign its rows; preview → payments; post → `Dr Bank Charges, Cr <bank ledger>`.
2. "ATM Cash" settled to *Cash*: a debit row posts as `contra` (`Dr Cash, Cr bank`).
3. Settling to a party control ledger → 422 `{ why: 'party_control' }`; to a ledger under Duties & Taxes → 422 `{ why: 'duties_taxes' }`.
4. A party linked to a Masters party cannot be settled (409 `{ kind: 'party' }`), and the reverse holds.
5. Unsettling a party with posted rows → 409 `STATEMENT_PARTY_HAS_POSTED`.
6. A party settled to the same bank ledger its rows come from: rows are skipped as `same_ledger` in preview.
7. The T-0411 UI's existing assign call (field `mastersParty`) still works unchanged.
8. Party-ledger export shows the settled ledger name.
9. Migration up → down → up clean; the CHECK refuses a row with both links (`psql`).
10. `pnpm lint`, `pnpm typecheck`, `pnpm build` green for `@books/backend`, `@books/shared`, both portals.

## Verification (tests paused)
`curl` script in the scratchpad for AC 1–8; `psql` for AC 9. `reviewer` re-runs AC 2, 3 and 6.

## Tests — DEFERRED (`reviewer` does not gate on this section)
`test-engineer`: D1 predicate everywhere "linked" is read; D2 allow-list; D3 type selection incl. contra and `same_ledger`; alias compatibility; export labels.
