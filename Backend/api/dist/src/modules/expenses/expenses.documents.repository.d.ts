import { type ExpenseStatus, type SettlementBase, type SettlementBaseFilter } from '@books/shared';
import type { PoolClient } from 'pg';
/**
 * T-1503 data access for `expenses`, `expense_lines` and the receipt rows linked to an expense: plain
 * SQL through the caller's client, every statement filtering `company_id` on top of forced RLS
 * (HANDOFF section 9.8). No business logic. Only the expenses module writes these tables (section
 * 3.1). Column names come from the closed lists below, never from input.
 */
export interface HeaderRow {
    id: string;
    status: ExpenseStatus;
    version: number;
    number: string | null;
    seriesKey: string | null;
    seriesSeq: string | null;
    financialYearId: string | null;
    date: string;
    paymentMode: 'paid' | 'payable';
    paidFromLedgerId: string | null;
    partyId: string | null;
    dueDate: string | null;
    vendorName: string | null;
    vendorGstin: string | null;
    vendorSnapshotName: string | null;
    vendorSnapshotGstin: string | null;
    vendorStateCode: string;
    vendorRegistered: boolean;
    vendorBillNumber: string | null;
    vendorBillKey: string | null;
    vendorBillDate: string | null;
    vendorBillFyId: string | null;
    recipientGstin: string | null;
    recipientStateCode: string | null;
    placeOfSupply: string;
    taxRegime: 'intra' | 'inter';
    pricesIncludeTax: boolean;
    roundOffEnabled: boolean;
    reference: string | null;
    notes: string | null;
    grossTotal: string;
    taxableTotal: string;
    cgstTotal: string;
    sgstTotal: string;
    igstTotal: string;
    cessTotal: string;
    rcmTaxTotal: string;
    itcTotal: string;
    costTaxTotal: string;
    roundOff: string;
    grandTotal: string;
    recurringProfileId: string | null;
    recurringOccurrence: string | null;
    voucherId: string | null;
    idempotencyKey: string | null;
    idempotencyHash: string | null;
    createdBy: string;
    postedAt: string | null;
    voidReason: string | null;
    createdAt: string;
}
export interface LineRow {
    id: string;
    expenseId: string;
    lineNo: number;
    categoryId: string;
    categoryName: string;
    ledgerId: string;
    description: string | null;
    sacCode: string | null;
    amount: string;
    taxRateId: string | null;
    taxRate: string;
    cessRate: string;
    cgstRate: string;
    sgstRate: string;
    igstRate: string;
    taxableAmount: string;
    cgstAmount: string;
    sgstAmount: string;
    igstAmount: string;
    cessAmount: string;
    reverseCharge: boolean;
    itcEligibility: 'eligible' | 'ineligible' | 'reversal';
    itcAmount: string;
    costTaxAmount: string;
    lineTotal: string;
}
export type HeaderWrite = Partial<Omit<HeaderRow, 'id' | 'version' | 'createdAt'>>;
export declare function findHeader(client: PoolClient, companyId: string, id: string, forUpdate?: boolean): Promise<HeaderRow | null>;
export declare function insertHeader(client: PoolClient, companyId: string, values: HeaderWrite & {
    createdBy: string;
}): Promise<string>;
/** Updates the given columns and always bumps `version` and `updated_*`. Returns the new version. */
export declare function updateHeader(client: PoolClient, companyId: string, id: string, values: HeaderWrite, updatedBy: string): Promise<number>;
/** Posting stamps: status, number, voucher, poster, approver and the vendor bill's financial year (recomputed at post). */
export declare function markPosted(client: PoolClient, companyId: string, id: string, stamp: {
    number: string;
    seriesKey: string;
    seriesSeq: number;
    financialYearId: string;
    vendorBillFyId: string | null;
    voucherId: string;
    postedBy: string;
    approvedBy: string;
}): Promise<number>;
export declare function markDiscarded(client: PoolClient, companyId: string, id: string, updatedBy: string): Promise<void>;
export declare function markVoided(client: PoolClient, companyId: string, id: string, userId: string, reason: string): Promise<void>;
export declare function findByIdempotencyKey(client: PoolClient, companyId: string, key: string): Promise<HeaderRow | null>;
/** Serialises same-key requests inside the transaction (the voucher engine's D18 pattern). */
export declare function lockIdempotencyKey(client: PoolClient, companyId: string, key: string): Promise<void>;
export declare function today(client: PoolClient): Promise<string>;
export interface LineWrite {
    lineNo: number;
    categoryId: string;
    categoryName: string;
    ledgerId: string;
    description: string | null;
    sacCode: string | null;
    amount: string;
    taxRateId: string | null;
    taxRate: string;
    cessRate: string;
    cgstRate: string;
    sgstRate: string;
    igstRate: string;
    taxableAmount: string;
    cgstAmount: string;
    sgstAmount: string;
    igstAmount: string;
    cessAmount: string;
    reverseCharge: boolean;
    itcEligibility: 'eligible' | 'ineligible' | 'reversal';
    itcAmount: string;
    costTaxAmount: string;
    lineTotal: string;
}
export declare function listLines(client: PoolClient, companyId: string, expenseId: string): Promise<LineRow[]>;
export declare function deleteLines(client: PoolClient, companyId: string, expenseId: string): Promise<void>;
export declare function insertLines(client: PoolClient, companyId: string, expenseId: string, lines: LineWrite[]): Promise<void>;
export interface ListFilter {
    status?: ExpenseStatus | undefined;
    paymentMode?: 'paid' | 'payable' | undefined;
    partyId?: string | undefined;
    categoryId?: string | undefined;
    paidFromLedgerId?: string | undefined;
    from?: string | undefined;
    to?: string | undefined;
    hasReceipt?: boolean | undefined;
    /** T-1506: only the drafts a recurring profile generated. */
    recurringProfileId?: string | undefined;
    search?: string | undefined;
    /** Restricts to these ids (review-state filter). */
    onlyIds?: string[] | undefined;
    sort: 'date' | 'number' | 'grandTotal';
    order: 'asc' | 'desc';
    page: number;
    pageSize: number;
}
export declare function listHeaders(client: PoolClient, companyId: string, f: ListFilter): Promise<{
    rows: HeaderRow[];
    total: number;
}>;
export declare function listUserNames(client: PoolClient, ids: string[]): Promise<Map<string, string>>;
/** Category names of each expense's lines, in line order (one query for a page). */
export declare function listCategoryNames(client: PoolClient, companyId: string, expenseIds: string[]): Promise<Map<string, string[]>>;
export interface ReceiptRow {
    id: string;
    expenseId: string | null;
    fileName: string;
    contentType: string;
    sizeBytes: number;
    status: 'queued' | 'processing' | 'extracted' | 'failed';
    uploadedBy: string;
    createdAt: string;
}
/** Live receipts linked to the given expenses (one query), oldest first. */
export declare function listReceipts(client: PoolClient, companyId: string, expenseIds: string[]): Promise<ReceiptRow[]>;
/**
 * D8: lock the named receipts (ascending id, so two saves cannot deadlock) and return them. A receipt that is
 * not live, not of this company, or linked to another expense is reported by the caller from what comes back.
 */
export declare function lockReceipts(client: PoolClient, companyId: string, ids: string[]): Promise<ReceiptRow[]>;
export declare function countLiveReceipts(client: PoolClient, companyId: string, expenseId: string): Promise<number>;
/** D8: link an unlinked receipt to the expense (the caller checked it is live and unlinked). */
export declare function linkReceipt(client: PoolClient, companyId: string, receiptId: string, expenseId: string, userId: string): Promise<void>;
export declare function receiptCounts(client: PoolClient, companyId: string, expenseIds: string[]): Promise<Map<string, number>>;
export interface DuplicateBill {
    id: string;
    number: string | null;
    status: ExpenseStatus;
}
/**
 * D4 and T-1501 D10: other expenses of the same vendor identity (party, else GSTIN) with the same bill key in the
 * same financial year (`fyId` null matches a null year). `statuses` picks posted (blocking) or draft (warning).
 */
export declare function findDuplicateBills(client: PoolClient, companyId: string, q: {
    partyId: string | null;
    vendorGstin: string | null;
    fyId: string | null;
    key: string;
    excludeId: string;
    statuses: ExpenseStatus[];
}): Promise<DuplicateBill[]>;
/** D11: does the party appear on any expense that is not discarded? */
export declare function partyHasExpenses(client: PoolClient, companyId: string, partyId: string): Promise<boolean>;
/** The name of a recurring profile linked from an expense, if any. */
export declare function recurringProfileName(client: PoolClient, companyId: string, profileId: string): Promise<string | null>;
/**
 * T-1602 D1: settlement base figures of payable expenses (party set, `payment_mode = 'payable'`). Expenses
 * have no credit notes, so `adjustments` is always 0.00. `ids` returns any status; otherwise posted only. Read-only.
 */
export declare function listPayableSettlementBases(client: PoolClient, companyId: string, f: SettlementBaseFilter): Promise<SettlementBase[]>;
