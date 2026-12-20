import { type ExpenseBody, type ExpenseDefaultsView, type ExpenseDetail, type ExpenseIssue, type ExpenseIssues, type ExpenseListQuery, type ExpenseSummary, type Paginated, type VoucherPreview, type SettlementBase, type SettlementBaseFilter } from '@books/shared';
import * as repo from './expenses.documents.repository.js';
import { type ExpenseVoucherLedgers } from './expenses.posting.js';
import type { ExpensesCtx } from './expenses.types.js';
import * as settingsService from '../settings/settings.service.js';
export interface Environment {
    defaults: Awaited<ReturnType<typeof settingsService.getDocumentDefaults>>;
    company: {
        gstin: string | null;
        stateCode: string | null;
    };
    today: string;
}
export declare function loadEnvironment(ctx: ExpensesCtx): Promise<Environment>;
/** The financial year row that contains `date`, or null when no row exists yet (T-1401 D2). */
export declare function financialYearIdOf(ctx: ExpensesCtx, date: string): Promise<string | null>;
export interface Prepared {
    header: repo.HeaderWrite;
    lines: repo.LineWrite[];
}
/** The body without the fields that are not stored on the expense. */
export type ExpenseSaveBody = Omit<ExpenseBody, 'receiptIds'> & {
    receiptIds?: string[] | undefined;
};
/**
 * D2, D3: resolve (category, tax rate, paid-from ledger, party), snapshot, fill defaults and compute.
 * The body carries inputs only; every amount stored here is the server's.
 */
export declare function prepare(ctx: ExpensesCtx, body: ExpenseSaveBody, env: Environment): Promise<Prepared>;
type AuditStep = 'created' | 'updated' | 'posted' | 'discarded' | 'voided';
/** Summaries carry number, date, party id, payment mode, total and line count: never line detail, notes or vendor text. */
export declare function audit(ctx: ExpensesCtx, step: AuditStep, header: Pick<repo.HeaderRow, 'id' | 'number' | 'date' | 'partyId' | 'paymentMode' | 'grandTotal'>, lineCount: number, extra?: Record<string, unknown>): Promise<void>;
/** `FOR UPDATE` on the header; a missing expense is not found. */
export declare function lockExpense(ctx: ExpensesCtx, id: string): Promise<repo.HeaderRow>;
export declare function assertState(header: repo.HeaderRow, allowed: repo.HeaderRow['status'], action: string, expectedVersion?: number): void;
/**
 * D8: "link these receipts too". Never unlinks. Each must be live, of this company, and unlinked or already
 * linked to this expense; at most 5 live receipts in total. Allowed on a draft only (the caller is a save).
 * Does not bump the expense version. T-1505 calls this through the service.
 */
export declare function linkReceipts(ctx: ExpensesCtx, expenseId: string, receiptIds: readonly string[]): Promise<number>;
/**
 * Creates a draft. `idempotency` makes the call replay-safe: the same key and body returns the earlier
 * expense (`replayed: true`), the same key with other content is `EXPENSE_IDEMPOTENCY_MISMATCH`.
 */
type CreateDraftOpts = {
    idempotency?: {
        key: string;
        hash: string;
    } | undefined;
    recurring?: {
        profileId: string;
        occurrence: string;
    } | undefined;
};
/** T-4201 D6: a database guard trip (BKS01) is a 409, never a 500. */
export declare function createDraft(ctx: ExpensesCtx, body: ExpenseSaveBody, opts?: CreateDraftOpts): Promise<{
    id: string;
    replayed: boolean;
}>;
/** Replaces every line (D1). Only a draft, and only at the version the caller saw. */
export declare function updateDraft(ctx: ExpensesCtx, id: string, body: ExpenseSaveBody, expectedVersion: number): Promise<void>;
/** Discards an unnumbered draft. A numbered expense is voided, never discarded. */
export declare function discardDraft(ctx: ExpensesCtx, id: string, expectedVersion: number): Promise<void>;
/** Allocates the number from the expense series in the financial year of the date, unless the expense already has one. */
export declare function allocateNumber(ctx: ExpensesCtx, header: repo.HeaderRow, fy: {
    id: string;
    token: string;
}): Promise<{
    number: string;
    seriesKey: string;
    seq: number;
}>;
/**
 * D4: the one validation (read-only), reused by the detail, by post and by the review adapter (T-1504).
 * `mode: 'post'` runs the full date rules and makes a posted duplicate vendor bill blocking; on a draft it is
 * a warning. Warnings never block (Q-EXP-17 A, Q-EXP-18 A).
 */
export declare function validateHeader(ctx: ExpensesCtx, header: repo.HeaderRow, lines: repo.LineRow[], mode: 'draft' | 'post', env?: Environment): Promise<ExpenseIssues>;
/** `validate(ctx, id)` (D1): read-only validation of a stored expense; post mode by default (reused by T-1504). */
export declare function validate(ctx: ExpensesCtx, id: string, mode?: 'draft' | 'post'): Promise<ExpenseIssues>;
/** Rethrows the first blocking issue as its typed error (post and submit refuse with the reason). */
export declare function throwFirstBlocking(issues: ExpenseIssues): void;
/** The ledgers a posting of this expense uses (D6). Resolves the logical defaults, provisioning a missing one in the caller's transaction. */
export declare function ledgersFor(ctx: ExpensesCtx, header: repo.HeaderRow, lines: repo.LineRow[], env: Environment): Promise<ExpenseVoucherLedgers>;
export declare function voucherFor(header: repo.HeaderRow, lines: repo.LineRow[], ledgers: ExpenseVoucherLedgers): Pick<import("../accounting/accounting.types.ts").VoucherInput, "type" | "date" | "lines">;
export declare function previewOf(ctx: ExpensesCtx, header: repo.HeaderRow, lines: repo.LineRow[], env: Environment): Promise<VoucherPreview | null>;
export declare function list(ctx: ExpensesCtx, query: ExpenseListQuery): Promise<Paginated<ExpenseSummary>>;
/** T-1506: the newest expenses a recurring profile generated, for the profile's detail. */
export declare function listForRecurringProfile(ctx: ExpensesCtx, profileId: string, limit: number): Promise<ExpenseSummary[]>;
/**
 * The full detail (D9): `voucherPreview` only for a caller holding `expenses.approve` and only while the
 * expense is a draft; issues are computed for a draft only.
 */
export declare function getDetail(ctx: ExpensesCtx, id: string, opts?: {
    issues?: ExpenseIssues;
}): Promise<ExpenseDetail>;
/** `GET /expenses/defaults` (T-1503 #1, D12): what the new-expense form needs in one call. */
export declare function getDefaults(ctx: ExpensesCtx): Promise<ExpenseDefaultsView>;
/**
 * D5: post a draft, all in the request transaction: lock, state and version, validate (blocking refuses with its
 * reason), date and financial year, number, voucher, status. Any failure rolls back everything, including the
 * number. The caller (controller) has already checked `expenses.approve`, the direct-post gate and `confirmed`.
 */
export declare function post(ctx: ExpensesCtx, id: string, body: {
    expectedVersion: number;
}): Promise<{
    warnings: ExpenseIssue[];
}>;
/**
 * D7: void (cancel) a posted expense. The voucher is voided, the number stays, the vendor bill number is free
 * again, linked receipts stay linked. The caller checked `expenses.delete` and the practice-control gate.
 */
export declare function voidExpense(ctx: ExpensesCtx, id: string, body: {
    expectedVersion: number;
    reason: string;
}): Promise<{
    warnings: ExpenseIssue[];
}>;
/** T-1602 D1: read-only settlement base figures of payable expenses for banking. See `SettlementBase`. */
export declare function listPayablesForSettlement(ctx: ExpensesCtx, filter: SettlementBaseFilter): Promise<SettlementBase[]>;
export {};
