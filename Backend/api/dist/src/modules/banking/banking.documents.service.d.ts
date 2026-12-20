import { type AllocationInput, type BankingCounterpartyInput, type BankingDefaultsView, type BankingDocumentDetail, type BankingDocumentSummary, type BankingIssue, type BankingIssues, type BankingListQuery, type ContraBody, type ContraListQuery, type Paginated, type ReceiptPaymentBody, type VoucherPreview } from '@books/shared';
import * as repo from './banking.documents.repository.js';
import { type ResolvedAllocation } from './banking.settlement.service.js';
import type { BankingCtx } from './banking.types.js';
/**
 * T-1603 D1: the receipts and payments core. Save (create and update, which resolve and snapshot), discard, list,
 * detail, validate, the row lock, the defaults, and post, void and reallocate (D4, D6, D7), which are the only
 * writers of a banking voucher and go through `accountingService.postVoucher` / `voidVoucher` (HANDOFF section 3.1).
 * Written for receipts and payments; T-1604 adds the contra rules (`prepareContra`, `validateContraHeader`, the contra
 * branches of the voucher, post and view code) to the same functions.
 *
 * Every function runs in the CALLER's transaction through `ctx.client` and never begins, commits or rolls back. A
 * failure part-way relies on the caller's rollback. The service takes no permission decisions: the controller does.
 */
export type DocType = 'receipt' | 'payment' | 'contra';
/** The two types that carry a counterparty and allocations. */
export type PaymentDocType = 'receipt' | 'payment';
type AuditStep = 'created' | 'updated' | 'posted' | 'discarded' | 'voided' | 'reallocated';
/** Summaries carry number, type, date, counterparty ids, amounts and the instrument: never narration or cheque text. */
export declare function audit(ctx: BankingCtx, step: AuditStep, h: Pick<repo.HeaderRow, 'id' | 'docType' | 'number' | 'date' | 'counterpartyKind' | 'partyId' | 'counterpartyLedgerId' | 'amount' | 'instrument'> & Partial<Pick<repo.HeaderRow, 'cashBankLedgerId' | 'contraToLedgerId'>>, extra?: Record<string, unknown>): Promise<void>;
/** `FOR UPDATE` on the header; a missing document, or one of the other type, is not found. */
export declare function lockDocument(ctx: BankingCtx, id: string, docType?: DocType): Promise<repo.HeaderRow>;
export declare function assertState(header: repo.HeaderRow, allowed: repo.HeaderRow['status'], action: string, expectedVersion?: number): void;
interface Counterparty {
    kind: 'party' | 'ledger';
    partyId: string | null;
    ledgerId: string | null;
    name: string;
}
/** D2: a party (active, any type) or a ledger that is none of cash/bank, party control, Duties & Taxes, or the bank ledger itself. */
export declare function resolveCounterparty(ctx: BankingCtx, cp: BankingCounterpartyInput, cashBankLedgerId: string): Promise<Counterparty>;
export interface Prepared {
    header: repo.HeaderWrite;
    allocations: ResolvedAllocation[];
    warnings: BankingIssue[];
}
/** D2: resolve, snapshot, check the allocations in save mode, and compute `allocated_total` and `on_account_amount`. */
export declare function prepare(ctx: BankingCtx, docType: PaymentDocType, body: ReceiptPaymentBody, docId?: string): Promise<Prepared>;
/** D1: resolve both ledgers, check the instrument and the cheque dating, build the header. No counterparty, no allocations. */
export declare function prepareContra(ctx: BankingCtx, body: ContraBody): Promise<repo.HeaderWrite>;
export interface CreateOptions {
    idempotency?: {
        key: string;
        hash: string;
    } | undefined;
    origin?: 'banking' | 'sales' | 'statement' | undefined;
    /** T-1607 D9: the statement line a receipt or payment is created from (posting reconciles it with that line). */
    statementTxnId?: string | undefined;
}
export declare function createDraft(ctx: BankingCtx, docType: PaymentDocType, body: ReceiptPaymentBody, opts?: CreateOptions): Promise<{
    id: string;
    replayed: boolean;
}>;
/** Replaces the whole draft (D1). Only a draft, and only at the version the caller saw. Old live allocation rows are released `reallocated`. */
export declare function updateDraft(ctx: BankingCtx, docType: PaymentDocType, id: string, body: ReceiptPaymentBody, expectedVersion: number): Promise<void>;
/** T-1604: creates a contra draft; same idempotency rule as `createDraft`. */
export declare function createContraDraft(ctx: BankingCtx, body: ContraBody, opts?: CreateOptions): Promise<{
    id: string;
    replayed: boolean;
}>;
/** T-1604: replaces the whole contra draft at the version the caller saw. */
export declare function updateContraDraft(ctx: BankingCtx, id: string, body: ContraBody, expectedVersion: number): Promise<void>;
/** Discards a draft (drafts carry no number). Its live allocations are released `discarded`. A posted document is voided, never discarded. */
export declare function discardDraft(ctx: BankingCtx, docType: DocType, id: string, expectedVersion: number): Promise<void>;
/**
 * D3: the one validation (read-only apart from the target locks of `post` mode), reused by post, by the detail and
 * by the review adapter (T-1605). `mode: 'post'` runs the full date rules, the cheque dating, the allocations in
 * post mode; `draft` mode reports the allocation findings as warnings. Warnings never block.
 */
export declare function validateHeader(ctx: BankingCtx, h: repo.HeaderRow, mode: 'draft' | 'post'): Promise<BankingIssues>;
/** `validate(ctx, id)` (D1): read-only validation of a stored document; post mode by default (reused by T-1605). */
export declare function validate(ctx: BankingCtx, id: string, mode?: 'draft' | 'post'): Promise<BankingIssues>;
/** Rethrows the first blocking issue as its typed error (post and submit refuse with the reason). */
export declare function throwFirstBlocking(issues: BankingIssues): void;
export declare function counterpartyLedgerOf(ctx: BankingCtx, h: repo.HeaderRow): Promise<string>;
/** `buildVoucherPreview` (D1): what posting will write, without writing; null when it cannot be built. */
export declare function buildVoucherPreview(ctx: BankingCtx, h: repo.HeaderRow): Promise<VoucherPreview | null>;
export declare function list(ctx: BankingCtx, docType: PaymentDocType, query: BankingListQuery, scope?: {
    onlyIds?: string[];
    createdBy?: string;
    origin?: 'banking' | 'sales' | 'statement';
}): Promise<Paginated<BankingDocumentSummary>>;
/** T-1604 #1: the contra list; `ledgerId` matches either side. */
export declare function listContras(ctx: BankingCtx, query: ContraListQuery): Promise<Paginated<BankingDocumentSummary>>;
/**
 * The full detail (D9): `voucherPreview` only for a caller holding `banking.approve` and only while the document is
 * a draft; issues are computed for a draft only; released allocations for a posted document only.
 */
export declare function getDetail(ctx: BankingCtx, id: string, docType?: DocType): Promise<BankingDocumentDetail>;
/** `GET /banking/defaults`: what the entry form needs in one call (a banking holder may lack `masters.view`). */
export declare function getDefaults(ctx: BankingCtx): Promise<BankingDefaultsView>;
/**
 * D4: post a draft, all in the request transaction: lock, state and version, validate (blocking refuses with its
 * reason), allocations re-validated in post mode under the target locks, the voucher through `postVoucher`, then the
 * document. The default series `voucher.<type>` numbers it (Q-BNK-02 A). Any failure rolls back everything, including
 * the number. The caller (controller) has already checked `banking.approve`, the direct-post gate and `confirmed`.
 */
export declare function post(ctx: BankingCtx, docType: DocType, id: string, body: {
    expectedVersion: number;
}): Promise<{
    warnings: BankingIssue[];
}>;
/**
 * D6: void a posted document. The voucher is voided, the number stays, live allocations are released `voided`, the
 * invoices and bills it settled are open again. A bounced document is not voided; a document inside a live
 * reconciliation match is not voided (undo the match first). Voiding an issued cheque's payment is how a cheque is
 * cancelled. The caller checked `banking.delete` and the posted-change gate.
 */
export declare function voidDocument(ctx: BankingCtx, docType: DocType, id: string, body: {
    expectedVersion: number;
    reason: string;
}): Promise<{
    warnings: BankingIssue[];
}>;
/**
 * D7: replace the allocations of a POSTED receipt or payment (party counterparty only). The old live rows are
 * released `reallocated`, the new set is validated in post mode (balances recomputed without the released rows) and
 * inserted, the totals are recomputed. The voucher is not touched: the party ledger line is the same. This is how an
 * advance is later adjusted against an invoice. The caller checked `banking.edit` and the posted-change gate.
 */
export declare function reallocate(ctx: BankingCtx, docType: PaymentDocType, id: string, body: {
    expectedVersion: number;
    allocations: AllocationInput[];
}): Promise<{
    warnings: BankingIssue[];
}>;
export {};
