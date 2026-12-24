# T-1601: Banking foundation: one migration for receipts, payments, contra, allocations and reconciliation matches; shared contracts; error reasons; the voucher void-guard registry; module skeleton

**Module:** M8 Banking · **Build step:** 16
**Depends on:** M7 merged (migration `0026_expenses.sql`; source type `expense`); T-1401/T-1402 merged (`purchase_documents`, source type `purchase_bill`); T-1301/T-1302/T-1305 merged (`sales_documents`, source types `sales_invoice`, `credit_note`; composite `UNIQUE (company_id, id)` on `parties`, `ledgers`); T-0801 (vouchers, `registerVoucherSource`, `voidVoucher`); T-0803 (`statement_txns.voucher_id`); T-0901/T-1001 (registries, review engine). Migration number: the next free one after 0026 (expected **0027**). If it is taken, use the next number and tell `architect`; never renumber a merged migration.
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `Backend/api/src/db/migrations/0027_banking.sql` + `.down.sql`; `db/schema/banking.ts` (+ export in `db/schema/index.ts`); `packages/shared/src/banking/{index,documents,allocations,cheques,reconciliation,compute}.ts` (+ export from the shared index); `packages/shared/src/settings/registry.ts` (one additive row); error reasons and audit actions (additive: `packages/shared/src/error-reasons.ts`, `Backend/api/src/common/error-catalog.ts`, `Backend/api/src/common/audit-contract.ts`; re-read first, M7 is editing them too); `modules/banking/{banking.routes,banking.errors,banking.types,banking.sources}.ts` and empty sub-plugins `banking.documents.routes.ts`, `banking.contra.routes.ts`, `banking.cheques.routes.ts`, `banking.reconciliation.routes.ts`, `banking.settlements.routes.ts`; `app.ts` (one additive `register`); `modules/accounting/accounting.sources.ts` and one call in `accounting.service.ts` `voidVoucher` (D9); `db/seeds/seed-banking.ts` (stub, wired into `db/seeds/index.ts`); `db/seeds/permission-matrix.ts` (D10, comments and the deferred list only); i18n `errors` (en + hi, both portals).
**Followed by:** T-1602 (settlement reads), then T-1603 → T-1604 → T-1605 → T-1606 → T-1607 (one chain: they share `modules/banking/` services and repositories).
**PO defaults this ticket builds on:** Q-ACC-06 A (advances received recorded without GST and flagged), Q-ROLE-10 A (Sales User receipts through `sales.create`), Q-REV-22 A (manual vouchers numbered on approval), Q-ACC-12 A, Q-ACC-21 A, HANDOFF §3.1 (single posting path), §6.1, §9.1, §9.7, §9.10; new M8 defaults **Q-BNK-01 … Q-BNK-18** (`docs/product-questions.md` §12k).

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks listed below.

## Goal

Lay the ground for M8 so every later ticket only adds behaviour: the tables for banking documents (receipt, payment, contra) with their cheque details, bill-wise allocations against sales invoices, purchase bills and payable expenses, and bank-reconciliation matches; the complete shared Zod contract; pure helpers for allocation and the reconciliation statement (one arithmetic, used by API and web); every error reason and audit action; the voucher-source and void-guard registrations; and the empty `modules/banking/` plugin.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **One document table, three types.** `banking_documents.doc_type` = `receipt` \| `payment` \| `contra`. A receipt debits the cash/bank ledger it was received into and credits the counterparty; a payment the reverse; a contra moves money between two cash/bank ledgers. A receipt or payment has a **counterparty** that is either a Masters **party** (its control ledger; allocations allowed) or a plain **ledger** (no allocations: rent, bank charges, interest, loans). | Mirrors the accounting type rules (T-0801 D10) and Tally's receipt/payment/contra; one lifecycle for all three. |
| D2 | **Numbering (Q-BNK-02 A).** Banking documents share the existing voucher series `voucher.receipt` (RV), `voucher.payment` (PV), `voucher.contra` (CV) with manual vouchers; the number is the voucher's, allocated by `postVoucher` when the document posts (Q-REV-22 A). Drafts and submissions carry no number. No new series key. | One RV/PV/CV sequence per FY, as an accountant expects. |
| D3 | **Voucher sources.** `registerVoucherSource('banking_document', { ownerModule: 'banking' })` and `registerVoucherSource('cheque_bounce', { ownerModule: 'banking' })` in `banking.sources.ts`, imported by `banking.routes.ts` at module load. | T-0801 D13: only banking voids its vouchers. |
| D4 | **Allocations** (`banking_allocations`). One row per (document, target). `target_type` = `sales_invoice` \| `purchase_bill` \| `expense`. `effect` = `settle` (reduces a balance owed in the normal direction: a receipt against an invoice, a payment against a bill or payable expense) or `refund` (reduces a credit balance: a payment to a customer against an invoice that a credit note made negative, a receipt from a supplier against a bill a debit note made negative; **Q-BNK-12 A**). Rows are never deleted: a release sets `released_at` and `release_reason` (`reallocated`, `discarded`, `voided`, `bounced`). Only **live** (unreleased) allocations of **posted** documents reduce a target's balance (**Q-BNK-14 A**); allocations on drafts and submissions show as pending. | A trail for every change; balances computed, never stored on the target. |
| D5 | **Target balance (one formula, shared).** `balance = partyAmount − adjustments − settledByLive + refundedByLive`, where `partyAmount` is the amount the target's voucher posted to the party's ledger (`grand_total` for invoices, bills and payable expenses), `adjustments` the posted credit notes (invoice) or debit notes (bill) linked to it, and the two sums are live allocations of posted banking documents with `effect` settle and refund. Status: `unpaid` (balance = partyAmount − adjustments > 0), `partly_paid` (0 < balance < that), `paid` (0), `credit` (< 0, refund due). `computeTargetBalance(...)` and `settlementStatusOf(...)` live in `@books/shared/banking/compute.ts` (`decimal.js`, strings in and out). | HANDOFF §9.7; web and API show the same figure. |
| D6 | **On account and advances.** `on_account_amount = amount − allocated_total` (≥ 0), stored on save. A receipt from a party with `on_account_amount > 0` is an **advance received**: v1 records it **without GST** and raises warning `BANKING_ADVANCE_NO_GST { amount }` for the accountant (**Q-ACC-06 A**). A payment to a party with an unallocated amount shows `BANKING_ON_ACCOUNT { amount }` (information; **Q-BNK-04 A**: no GST or RCM computed on advances paid). | Q-ACC-06 A says "flag", not "compute". |
| D7 | **Cheques live on the document** (1:1), not in a separate table: `instrument = 'cheque'` ⇔ `cheque_number` and `cheque_date` set. The cheque register (T-1606) is a view over these rows. Stored lifecycle facts are only `presented_on` and the bounce columns; the register status is **derived** (T-1606 D2): draft with a future cheque date → `post_dated`; draft otherwise → `due`; posted → `pending`, `presented` (presented_on set) or `cleared` (a live reconciliation match covers its voucher); `bounced`; voided/discarded → `cancelled`. | One source of truth; "cleared" can never disagree with the BRS. |
| D8 | **Reconciliation matches.** `bank_recon_matches` (one row per match, `method` `auto` \| `manual` \| `manual_date`, `cleared_on`, `status` `live` \| `undone`) and `bank_recon_match_entries` (each a **book** entry = one voucher's net amount on the bank account's ledger, or a **statement** entry = one `statement_txns` row; `amount` signed, money in positive). A match balances: Σ book = Σ statement, except `manual_date` (book entries only, a bank date typed by the user; **Q-BNK-16 A**). Partial unique indexes allow at most one live match per statement row and per (bank account, voucher). A voucher is matched by `voucher_id` + bank account, never by `voucher_lines.id`, because editing a posted voucher supersedes its lines (Q-ACC-03 A). | Many-to-one and one-to-many matches (a deposit slip of three cheques; a bounce plus its charges) without a many-to-many mess. |
| D9 | **Void-guard registry in accounting** (`accounting.sources.ts`): `registerVoucherVoidGuard(sourceType: string, guard: (ctx: AccountingCtx, sourceId: string) => Promise<void>)`; `voidVoucher` calls every guard registered for the voucher's `source_type` right after `assertNotOwnedBySource`, inside the caller's transaction. Banking registers guards for `sales_invoice`, `purchase_bill` and `expense` in T-1602. Accounting imports nothing from banking. | Sales, purchase and expenses void through `voidVoucher` already (T-1302 D8, T-1402 D8, T-1503 D7 all say "M8 adds its dependents check"); one hook, no edits to three modules, no import cycle. |
| D10 | **Permission keys: no grant changes.** Reconciliation actions need **`banking.edit` and `statement.approve`** together (**Q-BNK-01 A**): Business Owner, Accountant/Manager, CA Owner, CA Manager and CA Staff hold both (PRD §2.4 "Banking & reconciliation" Y); Data-Entry Operator and Article/Intern lack `statement.approve` (§2.4 "S": they enter receipts and payments but do not reconcile), Auditor reads. Remove the two rows of `DEFERRED_SCOPED_GRANTS` owned by M8 ("receipt against an invoice", "the banking reconciliation key") and replace them with a code comment naming Q-ROLE-10 A (T-1603 D11) and Q-BNK-01 A; CA Staff `banking.delete` stays deferred (Q-ROLE-09 A). | T-0602 asked M8 to name the key without granting it to the Operator; no new action word (HANDOFF §5.2 vocabulary unchanged). |
| D11 | **Review registry.** Add `{ key: 'contra', module: 'banking', posts: true, reviewable: true, available: false }` (**Q-BNK-17 A**). `receipt` and `payment` already exist (`available: false`); T-1605 flips all three. | Contra is a posting document like the others. |
| D12 | **Pure helpers** in `@books/shared/banking/compute.ts`: `computeTargetBalance`, `settlementStatusOf`, `allocateOldestFirst(amount, openItems)` (fills by `dueDate ?? date` then number, never above an item's balance; returns allocations and the remainder), `signedBookAmount(debit, credit)`, `computeBrs(input)` (D13). Money as strings, `decimal.js` only, no `Number()` on money. | One arithmetic for API and web. |
| D13 | **BRS arithmetic** (`computeBrs`): input `{ bookBalance, unreconciledBookIn, unreconciledBookOut, statementOnlyIn, statementOnlyOut, statementClosing \| null }`; output `{ bookBalance, addChequesNotPresented (= unreconciledBookOut), lessDepositsNotCredited (= unreconciledBookIn), addBankCreditsNotInBooks, lessBankDebitsNotInBooks, computedBankBalance, statementClosing, difference \| null }` with `computedBankBalance = bookBalance − unreconciledBookIn + unreconciledBookOut + statementOnlyIn − statementOnlyOut` (book balance Dr-positive; all "out" figures positive magnitudes). Worked example B6 below. | The standard Indian BRS layout, starting from the cash-book balance. |

### Worked examples (Company A demo; every later ticket's acceptance criteria use them)

Customer **Sharma Traders** has posted invoices INV-A 10,000.00 (1 Apr) and INV-B 5,900.00 (10 Apr). Bank account **HDFC Current** (created for the check, with its own new ledger "HDFC Current", opening 0, no other entries; the M7 seed's "HDFC Current A/c" is a different account). All dates in the current FY.

| # | Document | Voucher | Effect |
|---|---|---|---|
| B1 | Receipt 12,000.00, 15 Apr, NEFT (`instrument_reference` UTR123), into HDFC; allocate INV-A 10,000.00 + INV-B 2,000.00 | Receipt: Dr HDFC Current 12,000.00 / Cr Sharma Traders 12,000.00 | INV-A paid (0.00), INV-B partly paid (3,900.00) |
| B2 | Receipt 5,000.00, 20 Apr, cheque 123456 dated 20 Apr (drawee "SBI"); allocate INV-B 3,900.00 | Receipt: Dr HDFC 5,000.00 / Cr Sharma 5,000.00 | INV-B paid; on account 1,100.00 → warning `BANKING_ADVANCE_NO_GST { amount: "1100.00" }` |
| B3 | Credit note CN 1,000.00 against INV-A (M5), then payment 1,000.00, 22 Apr, cheque 000111 from HDFC to Sharma; allocate INV-A 1,000.00 `refund` | Payment: Dr Sharma 1,000.00 / Cr HDFC 1,000.00 | INV-A credit −1,000.00 → 0.00 |
| B4 | Cheque 123456 (B2) bounces 25 Apr, bank charges 250.00 to "Bank Charges" | Payment (source `cheque_bounce`): Dr Sharma 5,000.00, Dr Bank Charges 250.00 / Cr HDFC 5,250.00 | B2 → `bounced`; its allocation released; INV-B back to 3,900.00 |
| B5 | Contra 20,000.00, 18 Apr, cash deposit from Cash to HDFC | Contra: Dr HDFC 20,000.00 / Cr Cash 20,000.00 | — |
| B6 | Statement for HDFC (April): 15 Apr NEFT SHARMA Cr 12,000.00 · 18 Apr CASH DEP Cr 20,000.00 · 21 Apr CLG 123456 Cr 5,000.00 · 24 Apr RTN CHQ 123456 Dr 5,000.00 · 24 Apr CHQ RTN CHGS Dr 250.00 · 28 Apr INT CREDIT Cr 150.00; closing running balance 31,900.00 | — | Book balance 30 Apr = 12,000 + 5,000 − 1,000 − 5,250 + 20,000 = **30,750.00**. Auto-match pairs B1, B5, B2 (reference 123456); B4 is matched by hand to the two 24 Apr lines (−5,250 = −5,000 − 250). Unreconciled: cheque 000111 (out 1,000.00); bank-only interest (in 150.00). BRS: 30,750.00 + 1,000.00 − 0.00 + 150.00 − 0.00 = **31,900.00** = statement closing; difference **0.00**. |

## Scope: in

1. Migration `0027_banking.sql` with `.down.sql`, Drizzle `db/schema/banking.ts` (see *Data changes*).
2. Shared contract `@books/shared/banking` (D12, D13, and every request/response schema used by T-1602–T-1607, written once here; later tickets may add optional fields only, telling `architect`):
   - `bankingDocType`, `bankingDocStatus` (`draft|posted|bounced|discarded|voided`), `bankingOrigin` (`banking|sales|statement`), `bankingInstrument` (`cash|cheque|bank_transfer|upi|card|other`), `allocationTargetType`, `allocationEffect`, `settlementStatus`, `chequeRegisterStatus` (`post_dated|due|pending|presented|cleared|bounced|cancelled`), `reconMatchMethod`.
   - `allocationInput = { targetType, targetId, amount: money2 (> 0) }`; `receiptPaymentBody = { date, cashBankLedgerId, counterparty: { kind: 'party', partyId } | { kind: 'ledger', ledgerId }, amount: money2 (> 0), instrument, instrumentReference?, cheque?: { number: /^[0-9]{1,10}$/, date, bank? }, reference?, narration?, allocations?: allocationInput[0..200] }` (`.strict()`; refine: `cheque` iff `instrument === 'cheque'`; allocations only with a party counterparty; no duplicate target).
   - `contraBody = { date, fromLedgerId, toLedgerId, amount, instrument: 'cash'|'cheque'|'bank_transfer'|'other', instrumentReference?, cheque?, reference?, narration? }` (refine: from ≠ to).
   - Views: `bankingDocumentSummary`, `bankingDocumentDetail`, `openItem`, `settlementView`, `chequeRegisterRow`, `reconWorkspace`, `reconProposal`, `brsStatement` (field lists in T-1602–T-1607; define them here exactly as those tickets list them).
3. Registry row (D11). Error reasons (en + hi, both portals; statuses and params as listed in the ticket that raises them): `BANKING_DOCUMENT_NOT_FOUND` 404; `BANKING_STATE_INVALID` 409 `{ status, action }`; `BANKING_VERSION_CONFLICT` 409; `BANKING_IDEMPOTENCY_MISMATCH` 409; `BANKING_CASH_BANK_LEDGER_INVALID` 422; `BANKING_COUNTERPARTY_INVALID` 422 `{ reason: 'not_found'|'inactive'|'cash_bank'|'party_control'|'duties_taxes'|'same_as_bank' }`; `BANKING_PARTY_INVALID` 422; `BANKING_ALLOCATION_TARGET_INVALID` 422 `{ lineNo, reason: 'not_found'|'not_posted'|'other_party'|'wrong_direction'|'type_not_allowed' }`; `BANKING_ALLOCATION_EXCEEDS_BALANCE` 409 `{ lineNo, targetNumber, balance }`; `BANKING_ALLOCATION_EXCEEDS_AMOUNT` 422 `{ allocated, amount }`; `BANKING_TARGET_HAS_ALLOCATIONS` 409 `{ count, number }`; `BANKING_CHEQUE_POST_DATED` 409 `{ chequeDate }`; `BANKING_CHEQUE_NUMBER_USED` 409 `{ documentId, number }`; `BANKING_CHEQUE_STATE_INVALID` 409 `{ status, action }`; `BANKING_CHEQUE_CLEARED` 409; `BANKING_CONTRA_LEDGERS_INVALID` 422 `{ reason: 'same'|'not_cash_bank'|'inactive' }`; `BANKING_INSTRUMENT_INVALID` 422 `{ reason: 'cash_ledger_needs_cash'|'cheque_on_cash' }`; `BANKING_SALES_RECEIPT_RULES` 422 `{ reason: 'not_customer'|'not_invoice'|'not_fully_allocated'|'ledger_counterparty' }`; `BANKING_RECON_ACCOUNT_INVALID` 422; `BANKING_RECON_ENTRY_INVALID` 422 `{ reason, id }`; `BANKING_RECON_ALREADY_MATCHED` 409 `{ id }`; `BANKING_RECON_UNBALANCED` 422 `{ bookTotal, statementTotal }`; `BANKING_RECON_SELECTION_CHANGED` 409; `BANKING_RECON_NOT_CONFIRMED` 400; `BANKING_RECON_MATCH_NOT_FOUND` 404; `STATEMENT_TXN_RECONCILED` 409 (statement module, used by T-1607). Warning codes (not error reasons): `BANKING_ADVANCE_NO_GST`, `BANKING_ON_ACCOUNT`, `BANKING_CHEQUE_DUPLICATE`, `BANKING_ALLOCATION_PENDING_ELSEWHERE`, `DATE_IN_FUTURE`.
4. Audit actions: `BANKING_DOCUMENT_CREATED`, `_UPDATED`, `_POSTED`, `_DISCARDED`, `_VOIDED`, `_REALLOCATED`, `BANKING_CHEQUE_PRESENTED`, `BANKING_CHEQUE_BOUNCED`, `BANKING_RECON_MATCHED`, `BANKING_RECON_AUTO_MATCHED`, `BANKING_RECON_UNDONE`.
5. D9 void-guard registry, D3 source registration, D10 permission-matrix edit, the banking plugin skeleton (prefix `/banking`, sub-plugins empty), seed stub.

## Scope: out

Any endpoint or service behaviour (T-1602 onward). Review adapters (T-1605). Web. TDS on receipts and payments (M13). Settlement discount or short-payment write-off on receipts (**Q-BNK-08 A**). Bill-wise allocation of statement-posted or manual receipt/payment vouchers (**Q-BNK-03 A**, M49). BRS print and Excel export, cheque register report (M9 report catalog). Multi-currency (M32). Cheque books and unused-leaf tracking.

## Data changes: migration `0027_banking.sql` (reversible)

```sql
CREATE TYPE banking_doc_type AS ENUM ('receipt','payment','contra');
CREATE TYPE banking_doc_status AS ENUM ('draft','posted','bounced','discarded','voided');
CREATE TYPE banking_origin AS ENUM ('banking','sales','statement');
CREATE TYPE banking_counterparty_kind AS ENUM ('party','ledger');
CREATE TYPE banking_instrument AS ENUM ('cash','cheque','bank_transfer','upi','card','other');
CREATE TYPE banking_alloc_target AS ENUM ('sales_invoice','purchase_bill','expense');
CREATE TYPE banking_alloc_effect AS ENUM ('settle','refund');
CREATE TYPE banking_alloc_release AS ENUM ('reallocated','discarded','voided','bounced');
CREATE TYPE bank_recon_method AS ENUM ('auto','manual','manual_date');
CREATE TYPE bank_recon_status AS ENUM ('live','undone');
CREATE TYPE bank_recon_entry_kind AS ENUM ('book','statement');

CREATE TABLE banking_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  doc_type banking_doc_type NOT NULL,
  status banking_doc_status NOT NULL DEFAULT 'draft',
  origin banking_origin NOT NULL DEFAULT 'banking',
  version integer NOT NULL DEFAULT 1,
  number text, series_key text, series_seq bigint, financial_year_id uuid,
  date date NOT NULL,
  cash_bank_ledger_id uuid NOT NULL,        -- receipt: received into; payment: paid from; contra: from (credited)
  contra_to_ledger_id uuid,                 -- contra only (debited)
  counterparty_kind banking_counterparty_kind,
  party_id uuid, counterparty_ledger_id uuid,
  counterparty_name text,                   -- snapshot: party or ledger name, refreshed on draft save, frozen on posting
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  allocated_total numeric(18,2) NOT NULL DEFAULT 0 CHECK (allocated_total >= 0),
  on_account_amount numeric(18,2) NOT NULL DEFAULT 0 CHECK (on_account_amount >= 0),
  CHECK (allocated_total + on_account_amount = amount),
  instrument banking_instrument NOT NULL,
  instrument_reference text CHECK (instrument_reference IS NULL OR length(instrument_reference) <= 40),
  cheque_number text CHECK (cheque_number IS NULL OR cheque_number ~ '^[0-9]{1,10}$'),
  cheque_date date, cheque_bank text CHECK (cheque_bank IS NULL OR length(cheque_bank) <= 100),
  CHECK ((instrument = 'cheque') = (cheque_number IS NOT NULL AND cheque_date IS NOT NULL)),
  presented_on date,
  bounced_on date, bounce_reason text CHECK (bounce_reason IS NULL OR length(bounce_reason) <= 200),
  bounce_charges numeric(18,2) CHECK (bounce_charges IS NULL OR bounce_charges > 0),
  bounce_charges_ledger_id uuid, bounce_voucher_id uuid,
  CHECK (bounce_charges IS NULL OR bounce_charges_ledger_id IS NOT NULL),
  CHECK ((status = 'bounced') = (bounced_on IS NOT NULL AND bounce_voucher_id IS NOT NULL)),
  reference text CHECK (reference IS NULL OR length(reference) <= 60),
  narration text CHECK (narration IS NULL OR length(narration) <= 1000),
  statement_txn_id uuid,                    -- origin 'statement' (T-1607); service-checked, no FK across modules' write paths
  voucher_id uuid,
  posted_by uuid REFERENCES users(id), posted_at timestamptz, approved_by uuid REFERENCES users(id),
  voided_by uuid REFERENCES users(id), voided_at timestamptz,
  void_reason text CHECK (void_reason IS NULL OR length(void_reason) BETWEEN 1 AND 500),
  idempotency_key text, idempotency_hash char(64),
  created_by uuid NOT NULL REFERENCES users(id), updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (CASE doc_type
    WHEN 'contra' THEN counterparty_kind IS NULL AND party_id IS NULL AND counterparty_ledger_id IS NULL
                       AND contra_to_ledger_id IS NOT NULL AND contra_to_ledger_id <> cash_bank_ledger_id AND allocated_total = 0
    ELSE contra_to_ledger_id IS NULL AND (
         (counterparty_kind = 'party' AND party_id IS NOT NULL AND counterparty_ledger_id IS NULL)
      OR (counterparty_kind = 'ledger' AND counterparty_ledger_id IS NOT NULL AND party_id IS NULL AND allocated_total = 0))
  END),
  CHECK (status NOT IN ('posted','bounced','voided') OR (voucher_id IS NOT NULL AND number IS NOT NULL)),
  CHECK (origin <> 'sales' OR (doc_type = 'receipt' AND counterparty_kind = 'party')),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, party_id) REFERENCES parties (company_id, id),
  FOREIGN KEY (company_id, cash_bank_ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, contra_to_ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, counterparty_ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, bounce_charges_ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  FOREIGN KEY (company_id, bounce_voucher_id) REFERENCES vouchers (company_id, id)
);
CREATE INDEX banking_documents_list_idx ON banking_documents (company_id, doc_type, status, date DESC);
CREATE INDEX banking_documents_party_idx ON banking_documents (company_id, party_id) WHERE party_id IS NOT NULL;
CREATE UNIQUE INDEX banking_documents_idempotency_key ON banking_documents (company_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
-- An issued cheque leaf is used once per bank ledger (the race guard for T-1603 D7).
CREATE UNIQUE INDEX banking_documents_issued_cheque_key ON banking_documents (company_id, cash_bank_ledger_id, cheque_number)
  WHERE instrument = 'cheque' AND doc_type IN ('payment','contra') AND status IN ('posted','bounced');
CREATE UNIQUE INDEX banking_documents_statement_txn_key ON banking_documents (company_id, statement_txn_id)
  WHERE statement_txn_id IS NOT NULL AND status NOT IN ('discarded','voided');

CREATE TABLE banking_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  banking_document_id uuid NOT NULL,
  line_no smallint NOT NULL CHECK (line_no BETWEEN 1 AND 200),
  target_type banking_alloc_target NOT NULL,
  target_id uuid NOT NULL,
  target_number text NOT NULL, target_date date NOT NULL,     -- snapshots for lists
  effect banking_alloc_effect NOT NULL,
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  released_at timestamptz, released_by uuid REFERENCES users(id), release_reason banking_alloc_release,
  CHECK ((released_at IS NULL) = (release_reason IS NULL)),
  created_by uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, banking_document_id) REFERENCES banking_documents (company_id, id)
);
CREATE UNIQUE INDEX banking_allocations_live_key ON banking_allocations (banking_document_id, target_type, target_id) WHERE released_at IS NULL;
CREATE INDEX banking_allocations_target_idx ON banking_allocations (company_id, target_type, target_id) WHERE released_at IS NULL;

CREATE TABLE bank_recon_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  bank_account_id uuid NOT NULL REFERENCES bank_accounts(id),
  method bank_recon_method NOT NULL,
  cleared_on date NOT NULL,
  book_total numeric(18,2) NOT NULL, statement_total numeric(18,2),
  CHECK ((method = 'manual_date') = (statement_total IS NULL)),
  CHECK (method = 'manual_date' OR book_total = statement_total),
  status bank_recon_status NOT NULL DEFAULT 'live',
  created_by uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(),
  undone_by uuid REFERENCES users(id), undone_at timestamptz,
  undo_reason text CHECK (undo_reason IS NULL OR length(undo_reason) <= 200),
  CHECK ((status = 'undone') = (undone_at IS NOT NULL)),
  UNIQUE (company_id, id)
);
CREATE INDEX bank_recon_matches_account_idx ON bank_recon_matches (company_id, bank_account_id, status, cleared_on);

CREATE TABLE bank_recon_match_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  match_id uuid NOT NULL,
  bank_account_id uuid NOT NULL REFERENCES bank_accounts(id),
  kind bank_recon_entry_kind NOT NULL,
  voucher_id uuid, statement_txn_id uuid,
  CHECK ((kind = 'book') = (voucher_id IS NOT NULL AND statement_txn_id IS NULL)),
  CHECK ((kind = 'statement') = (statement_txn_id IS NOT NULL AND voucher_id IS NULL)),
  amount numeric(18,2) NOT NULL CHECK (amount <> 0),          -- signed: money in > 0
  live boolean NOT NULL DEFAULT true,
  FOREIGN KEY (company_id, match_id) REFERENCES bank_recon_matches (company_id, id),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id)
);
CREATE UNIQUE INDEX bank_recon_entries_live_statement_key ON bank_recon_match_entries (company_id, statement_txn_id) WHERE live AND kind = 'statement';
CREATE UNIQUE INDEX bank_recon_entries_live_book_key ON bank_recon_match_entries (company_id, bank_account_id, voucher_id) WHERE live AND kind = 'book';
CREATE INDEX bank_recon_entries_match_idx ON bank_recon_match_entries (match_id);
```

RLS on all four tables exactly as `0025_purchase.sql` does for its tables (company policy on `company_id`, the writecheck pattern), the same `updated_at` trigger, and a **no-DELETE** guard on every table (financial records and trails are never deleted, HANDOFF §9.10; releases and undos are UPDATEs). `.down.sql` drops in reverse order. Drizzle mirrors the SQL (typing only; the SQL is the source of truth, as `accounting.ts` says).

## Endpoints

None.

## Permission keys

None used yet. D10 records the decision: `banking.view|create|edit|approve|delete` (company scope) for documents; `banking.edit` + `statement.approve` for reconciliation; `sales.create|edit|view` for the Sales User receipt route (T-1603 D11); `sales.view`, `purchase.view`, `expenses.view` for settlement reads (T-1602). No key added, none granted.

## Acceptance criteria

1. `pnpm db:migrate` applies 0027 after 0026; down then up works; `\d banking_documents` shows every CHECK above; a `DELETE FROM banking_allocations` as `books` fails on the guard.
2. Inserting (by `psql`, as the app role with the company session set) a contra with `contra_to_ledger_id = cash_bank_ledger_id`, a receipt with `instrument = 'cheque'` and no cheque number, and a ledger-counterparty receipt with `allocated_total > 0` each fail their CHECK. A second live allocation of one document to the same invoice fails the unique index.
3. A row of Company B is invisible with Company A's session (RLS).
4. `computeBrs` returns B6's figures exactly (`computedBankBalance` "31900.00", `difference` "0.00"); `computeTargetBalance` gives INV-A "-1000.00" after B1 + CN and "0.00" after B3; `allocateOldestFirst("12000.00", [INV-A 10000.00, INV-B 5900.00])` gives 10,000.00 + 2,000.00, remainder "0.00".
5. Registering a void guard for `sales_invoice` that throws makes `voidVoucher` on a sales-invoice voucher fail inside the transaction with nothing changed; a voucher of another source type is unaffected.
6. `findReviewDocumentType('contra')` returns the banking row with `available: false`; the web Settings review-policy screen does not show it yet.
7. `DEFERRED_SCOPED_GRANTS` no longer lists the two M8 rows; `permissionsForRole` output for every role is byte-identical to before (no grant changed).
8. The API boots with the empty banking plugin registered; lint, typecheck, build and `i18n:check` pass (every new reason has en and hi in both portals).

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; migrate up/down/up and the `psql` checks of AC 1–3 on a scratch stack (own Postgres and Redis on unique ports, never the reserved ones; `books` role superuser for seeding); a `tsx` one-liner for AC 4 and AC 5; stop your own processes by PID. `test-engineer` later: compute fixtures B1–B6, CHECK/RLS suite, void-guard unit test.
