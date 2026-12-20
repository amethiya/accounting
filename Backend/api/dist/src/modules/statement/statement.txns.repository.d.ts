import type { StatementTxnFilter } from '@books/shared';
import type { PoolClient } from 'pg';
/**
 * Data access for `statement_txns` (T-0402). The extracted columns
 * (`txn_date`, `narration`, `reference`, `debit`, `credit`, `running_balance`,
 * `confidence`, `page`, `seq`) are INSERT-only: no function here updates them,
 * and none may ever be added (T-0402 *Data changes*). There is no DELETE.
 */
export interface NewTxn {
    uploadId: string;
    bankAccountId: string;
    seq: number;
    page: number;
    sourceRow: number | null;
    txnDate: string;
    narration: string;
    reference: string | null;
    debit: string | null;
    credit: string | null;
    runningBalance: string | null;
    /** Fixed-4-decimal string, e.g. "0.9500". */
    confidence: string;
    balanceMismatch: boolean;
    channel: string;
    detectedPartyRaw: string | null;
    detectedPartyVpa: string | null;
    detectedPartyId: string | null;
    detectionScore: string | null;
    side: 'purchase' | 'sales';
    duplicateOfTxnId: string | null;
    fingerprint: string | null;
}
/** Bulk insert in chunks of 500 rows (T-0402 step 3). `side_source` takes its default, `auto`. */
export declare function insertTxns(client: PoolClient, companyId: string, txns: NewTxn[]): Promise<void>;
/**
 * For each fingerprint, the EARLIEST existing row (by created_at, then seq) in
 * the same company and bank account, in a parsed upload other than `uploadId`
 * (M2-D10b).
 */
export declare function findDuplicateCandidates(client: PoolClient, companyId: string, bankAccountId: string, uploadId: string, fingerprints: string[]): Promise<Map<string, string>>;
/** How many of an upload's txns a user has assigned to a party (blocks discard). */
export declare function countAssignedForUpload(client: PoolClient, companyId: string, uploadId: string): Promise<number>;
/**
 * Discard: rows in OTHER uploads that were flagged as duplicates of this
 * upload's rows stop being duplicates (otherwise they would stay hidden with
 * nothing visible behind them). Only the flag is cleared — never an extracted
 * column. Returns how many rows were cleared.
 */
export declare function clearDuplicatesPointingInto(client: PoolClient, companyId: string, uploadId: string): Promise<number>;
/**
 * THE visible-txn predicate, defined once: every txn read and write joins
 * `statement_uploads` and requires `status = 'parsed'`, so rows of discarded,
 * failed or in-flight uploads are invisible and unassignable.
 */
export declare const VISIBLE_TXNS = "statement_txns t\n  JOIN statement_uploads u ON u.id = t.upload_id AND u.status = 'parsed' AND u.company_id = t.company_id";
interface Where {
    sql: string;
    params: unknown[];
}
/**
 * The ONE WHERE-clause builder behind the list, its summary and every
 * filter-mode selection, so they cannot drift apart. Duplicates are excluded
 * unless `flags === 'duplicate'` (M2-D10).
 */
export declare function buildTxnWhere(companyId: string, filter: StatementTxnFilter): Where;
export interface TxnRow {
    id: string;
    uploadId: string;
    bankAccountId: string;
    bankAccountName: string;
    seq: number;
    page: number;
    txnDate: string;
    narration: string;
    reference: string | null;
    debit: string | null;
    credit: string | null;
    runningBalance: string | null;
    confidence: string;
    balanceMismatch: boolean;
    channel: string;
    detectedPartyRaw: string | null;
    detectedPartyId: string | null;
    detectedPartyName: string | null;
    assignedPartyId: string | null;
    assignedPartyName: string | null;
    assignedById: string | null;
    assignedByName: string | null;
    assignedAt: string | null;
    side: 'purchase' | 'sales';
    sideSource: 'auto' | 'user';
    duplicateOfTxnId: string | null;
    duplicateOfUploadId: string | null;
    voucherId: string | null;
    postedAt: string | null;
    createdAt: string;
}
export declare function findVisibleTxn(client: PoolClient, companyId: string, id: string): Promise<TxnRow | null>;
export interface ListTxnsInput {
    companyId: string;
    filter: StatementTxnFilter;
    page: number;
    pageSize: number;
    /** Whitelisted by the service. */
    sort: 'txn_date' | 'amount' | 'confidence';
    sortDir: 'asc' | 'desc';
}
export declare function listTxns(client: PoolClient, input: ListTxnsInput): Promise<{
    rows: TxnRow[];
    summary: {
        count: number;
        totalDebit: string;
        totalCredit: string;
        postedCount: number;
    };
}>;
export interface LockedTxn {
    id: string;
    assignedPartyId: string | null;
    isDuplicate: boolean;
    isPosted: boolean;
    debit: string | null;
    credit: string | null;
}
/** Locks the selected ids that are visible. A missing id is simply absent from the result. */
export declare function lockVisibleTxnsByIds(client: PoolClient, companyId: string, ids: string[]): Promise<LockedTxn[]>;
/** Locks every row matching the filter (capped one past the 10,000 limit, so an oversized match cannot be mistaken for a smaller one). */
export declare function lockVisibleTxnsByFilter(client: PoolClient, companyId: string, filter: StatementTxnFilter, limit: number): Promise<LockedTxn[]>;
export interface MovedTxn {
    id: string;
    debit: string | null;
    credit: string | null;
}
export declare function assignTxns(client: PoolClient, companyId: string, ids: string[], partyId: string, userId: string): Promise<MovedTxn[]>;
export declare function unassignTxns(client: PoolClient, companyId: string, ids: string[], fromPartyId: string): Promise<MovedTxn[]>;
export interface LockedSingleTxn {
    id: string;
    side: 'purchase' | 'sales';
    sideSource: 'auto' | 'user';
    isDebit: boolean;
    duplicateOfTxnId: string | null;
    isPosted: boolean;
}
/** Locks one visible row for a side change or a duplicate clear. */
export declare function lockVisibleTxn(client: PoolClient, companyId: string, id: string): Promise<LockedSingleTxn | null>;
export declare function setTxnSide(client: PoolClient, companyId: string, id: string, side: 'purchase' | 'sales', sideSource: 'auto' | 'user'): Promise<void>;
export declare function clearTxnDuplicate(client: PoolClient, companyId: string, id: string): Promise<void>;
/** Merge: every row of the source party, whatever its upload's status (no visibility predicate on purpose). */
export declare function countTxnsTouchingParty(client: PoolClient, companyId: string, partyId: string): Promise<number>;
/** Merge: `assigned_by` and `assigned_at` are kept — the human decision is unchanged. */
export declare function repointTxnParty(client: PoolClient, companyId: string, fromId: string, toId: string): Promise<void>;
export interface SummaryCounts {
    totalCount: number;
    assignedCount: number;
    unassignedCount: number;
    unidentifiedUnassignedCount: number;
    duplicateCount: number;
    lowConfidenceUnassignedCount: number;
    assignedPurchaseTotal: string;
    assignedSalesTotal: string;
}
/** Every count is LIVE and uses the visible-txn predicate. */
export declare function summaryCounts(client: PoolClient, companyId: string, bankAccountId: string | undefined): Promise<SummaryCounts>;
/** Rows of an upload that are posted to the books (blocks discard, D7). Every row, whatever the upload's status. */
export declare function countPostedForUpload(client: PoolClient, companyId: string, uploadId: string): Promise<number>;
/** Posted rows assigned to a statement party (blocks re-link, unlink and merge, D7). */
export declare function countPostedForParty(client: PoolClient, companyId: string, partyId: string): Promise<number>;
/** One visible, non-duplicate statement line for bank reconciliation (banking reads these through the statement service only). */
export interface ReconTxnRow {
    txnId: string;
    bankAccountId: string;
    date: string;
    narration: string;
    reference: string | null;
    debit: string | null;
    credit: string | null;
    runningBalance: string | null;
    uploadId: string;
    seq: number;
    channel: string;
    voucherId: string | null;
}
/** Lines of one bank account on or before `to` (and on or after `from`), or exactly `txnIds`; duplicates are left out. Oldest first, capped. */
export declare function listReconTxns(client: PoolClient, companyId: string, bankAccountId: string | null, opts: {
    to?: string;
    from?: string;
    txnIds?: string[];
    limit?: number;
    lock?: boolean;
}): Promise<ReconTxnRow[]>;
/** The running balance of the last visible, non-duplicate line on or before `asOf` (by date, then the upload's parse time, then seq); null when none or it has none. */
export declare function findClosingBalance(client: PoolClient, companyId: string, bankAccountId: string, asOf: string): Promise<string | null>;
/** Latest line date of an account's visible lines (the reconciliation account list). */
export declare function findLatestTxnDate(client: PoolClient, companyId: string, bankAccountIds: string[]): Promise<Map<string, string>>;
export {};
