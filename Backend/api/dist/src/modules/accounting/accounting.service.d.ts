import type { Paginated } from '@books/shared';
import { provisionCompanyDefaults as provisionDefaults } from './accounting.provisioning.js';
import * as repo from './accounting.repository.js';
import type { AccountingCtx, AccountingSettings, FinancialYear, ListVouchersQuery, PostOptions, VoucherDetail, VoucherInput, VoucherSummary, VoucherVersion, VoucherWarning } from './accounting.types.js';
export { registerVoucherSource, registerVoucherVoidGuard, registerVoucherChangeGuard } from './accounting.sources.js';
export { cashFlow } from './accounting.cash-flow.service.js';
export { registerPeriodicStockValuer, type PeriodicStockValuer, type StockFigure } from './accounting.stock-valuer.js';
/**
 * T-1201 D11: the date rules every dated document shares (books start, the
 * Q-ACC-22 A maximum, the period lock, a closed financial year), for modules
 * that write dated records of their own (inventory). Returns the financial
 * year of `date`. With `dryRun` it never creates the FY row (a validation
 * must not write); the returned year then carries an empty `id` when the row
 * does not exist yet, exactly like `validateVoucher`.
 */
export declare function assertDocumentDate(ctx: AccountingCtx, date: string, opts?: {
    dryRun?: boolean;
}): Promise<{
    financialYear: FinancialYear;
}>;
/**
 * T-1203: the date rule for READS of dated state (stock "as of" a date). The date must be on or
 * after the books start and within the Q-ACC-22 A maximum; the period lock and closed years do
 * not apply to a read. `date` omitted means the company's today (or the books start when that is later). Returns the date to use, the
 * company's today and its financial-year start month. Writes nothing.
 */
export declare function resolveReadDate(ctx: AccountingCtx, date: string | undefined): Promise<{
    date: string;
    today: string;
    startMonth: number;
    booksStartDate: string;
}>;
/** T-1202: the company's financial-year rows (read-only, oldest first). Rows are created lazily by the first dated write. */
export declare function listFinancialYears(ctx: AccountingCtx): Promise<FinancialYear[]>;
/**
 * T-1302 D10: a ledger's closing balance as of a date, as a signed decimal string (debit positive).
 * Same arithmetic as the ledger-balances report: balance-sheet ledgers carry everything up to the
 * date; income and expense ledgers restart at the financial-year start. Read-only.
 */
export declare function getLedgerClosingBalance(ctx: AccountingCtx, ledgerId: string, asOf: string): Promise<string>;
/**
 * T-1607 D1: the posted vouchers with current lines on a ledger, one row per voucher with its signed net on that
 * ledger (debit minus credit; zero nets omitted). Banking reads the bank ledger's book entries here. Read-only.
 */
export type LedgerVoucherNet = repo.LedgerVoucherNet;
export declare function listLedgerVoucherNets(ctx: AccountingCtx, ledgerId: string, opts: {
    to?: string;
    from?: string;
    voucherIds?: string[];
    limit?: number;
}): Promise<LedgerVoucherNet[]>;
/** T-1202: the company's financial-year start month (1-12), for modules that bucket dates into years. */
export declare function getFyStartMonth(ctx: AccountingCtx): Promise<number>;
/** D12-2: a read-only dry run returning the same errors a post would, plus warnings. */
export declare function validateVoucher(ctx: AccountingCtx, input: VoucherInput): Promise<{
    warnings: VoucherWarning[];
}>;
/** What an HTTP caller needs to answer 201 for a new voucher and 200 for an idempotent replay. */
export interface WriteResult {
    voucher: VoucherDetail;
    replayed: boolean;
}
/** THE posting path: creates the voucher and puts it straight into the books. */
export declare function postVoucher(ctx: AccountingCtx, input: VoucherInput, opts?: PostOptions): Promise<VoucherDetail>;
/** `postVoucher` for an HTTP route: also says whether the call was an idempotent replay. */
export declare function postVoucherTracked(ctx: AccountingCtx, input: VoucherInput, opts?: PostOptions): Promise<WriteResult>;
export declare function createDraftVoucher(ctx: AccountingCtx, input: VoucherInput): Promise<VoucherDetail>;
/** `createDraftVoucher` for an HTTP route: honours `input.idempotency` and reports a replay. */
export declare function createDraftVoucherTracked(ctx: AccountingCtx, input: VoucherInput): Promise<WriteResult>;
/**
 * T-0803 ownership decision: a source-owned voucher belongs to its module in
 * EVERY state, draft included. The HTTP API never accepts a `source`, so a
 * source-owned draft can only come from a module; the three draft operations
 * below refuse it unless the owning module passes `viaSourceModule`. Statement
 * posting never creates drafts at all (it calls `postVoucher` directly).
 */
export declare function updateDraftVoucher(ctx: AccountingCtx, id: string, input: VoucherInput, expectedVersion: number, opts?: {
    viaSourceModule?: string;
}): Promise<VoucherDetail>;
export declare function postDraftVoucher(ctx: AccountingCtx, id: string, opts: {
    expectedVersion: number;
    numbering?: NonNullable<VoucherInput['numbering']>['assigned'];
    approvedBy?: string;
    viaSourceModule?: string;
}): Promise<VoucherDetail>;
export declare function discardDraftVoucher(ctx: AccountingCtx, id: string, expectedVersion: number, opts?: {
    viaSourceModule?: string;
}): Promise<VoucherDetail>;
/** Q-ACC-03 A: a posted voucher is editable until its period is locked; the edit log keeps every state. */
export declare function editPostedVoucher(ctx: AccountingCtx, id: string, input: VoucherInput, opts: {
    expectedVersion: number;
    reason?: string;
}): Promise<VoucherDetail>;
/** Posted vouchers are never deleted (HANDOFF §9.10): void keeps the row, the number and the lines. */
export declare function voidVoucher(ctx: AccountingCtx, id: string, opts: {
    expectedVersion: number;
    reason: string;
    viaSourceModule?: string;
}): Promise<VoucherDetail>;
/**
 * D16: a new posted journal with every side swapped, dated by the caller
 * (it may fall in an open period although the original is locked). The
 * original stays posted and untouched; at most one live reversal per voucher.
 * Returns the NEW voucher.
 */
export declare function reverseVoucher(ctx: AccountingCtx, id: string, opts: {
    expectedVersion: number;
    date: string;
    narration?: string;
    idempotency?: VoucherInput['idempotency'];
}): Promise<VoucherDetail>;
/** `reverseVoucher` for an HTTP route: a replay of the same key returns the earlier reversal. */
export declare function reverseVoucherTracked(ctx: AccountingCtx, id: string, opts: {
    expectedVersion: number;
    date: string;
    narration?: string;
    idempotency?: VoucherInput['idempotency'];
}): Promise<WriteResult>;
export declare function getVoucher(ctx: AccountingCtx, id: string): Promise<VoucherDetail>;
export declare function listVouchers(ctx: AccountingCtx, query: ListVouchersQuery): Promise<Paginated<VoucherSummary>>;
export type VoucherRef = repo.VoucherRef;
/** For a source module that lists its own rows with their vouchers (T-0803). Read-only, company-scoped; missing ids are absent. */
export declare function getVoucherRefs(client: AccountingCtx['client'], companyId: string, ids: string[]): Promise<VoucherRef[]>;
export declare function getVoucherHistory(ctx: AccountingCtx, id: string): Promise<VoucherVersion[]>;
export declare function getSettings(ctx: AccountingCtx): Promise<AccountingSettings>;
/** Changeable only while the company has no posted voucher (D7, BKA07). */
export declare function setBooksStart(ctx: AccountingCtx, date: string): Promise<AccountingSettings>;
/** D7: the one period lock. `expectedLockedThrough` is an optimistic check against a concurrent change. */
export declare function setPeriodLock(ctx: AccountingCtx, input: {
    lockedThrough: string | null;
    expectedLockedThrough: string | null;
}): Promise<AccountingSettings>;
/** A voucher with its current lines, for the settle-on-account feature. `forUpdate` takes the same row lock as `lockVoucher`. */
export type SettleableVoucher = repo.SettleableVoucherRow;
export declare function getVoucherForSettlement(ctx: AccountingCtx, voucherId: string, opts?: {
    forUpdate?: boolean;
}): Promise<SettleableVoucher | null>;
/**
 * Posted, non-reversed receipt/payment/journal vouchers entered by hand or posted by the statement engine
 * (`source_type` null or `statement_txn`) that have a current line on one of `ledgerIds`.
 */
export declare function listSettleableVouchers(ctx: AccountingCtx, filter: {
    ledgerIds: string[];
    from?: string;
    to?: string;
    voucherIds?: string[];
}): Promise<SettleableVoucher[]>;
/** Called by tenancy right after Masters provisioning, in the same widened session. */
export declare const provisionCompanyDefaults: typeof provisionDefaults;
export { peekLedgerDefaults, resolveLedgerDefaults, type LedgerDefaultRef } from './accounting.ledger-defaults.js';
/**
 * T-1907: Σ debit and Σ credit of posted vouchers dated in [from, to] on the given ledgers, in one grouped query.
 * A ledger with no movement is absent from the result. Company-scoped through `ctx`.
 */
export declare function getLedgerMovements(ctx: Pick<AccountingCtx, 'client' | 'companyId'>, ledgerIds: readonly string[], from: string, to: string): Promise<{
    ledgerId: string;
    debit: string;
    credit: string;
}[]>;
