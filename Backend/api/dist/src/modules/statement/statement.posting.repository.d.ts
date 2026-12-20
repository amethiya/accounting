import type { StatementTxnFilter } from '@books/shared';
import type { PoolClient } from 'pg';
/**
 * Data access for statement posting (T-0803). Reads and writes only this
 * module's own tables; the books are reached through `accountingService`.
 * No business rule lives here.
 */
export interface PostingCandidate {
    id: string;
    uploadId: string;
    uploadCreatedAt: string;
    bankAccountId: string;
    seq: number;
    txnDate: string;
    narration: string;
    reference: string | null;
    debit: string | null;
    credit: string | null;
    confidence: string;
    balanceMismatch: boolean;
    assignedPartyId: string | null;
    assignedBy: string | null;
    /** The assigned statement party's state; null when the row is unassigned. */
    partyStatus: 'active' | 'merged' | null;
    mastersPartyId: string | null;
    /** T-0804: the ledger the assigned statement party settles to (instead of a Masters party). */
    settleLedgerId: string | null;
    isDuplicate: boolean;
    voucherId: string | null;
    side: 'purchase' | 'sales';
}
export type CandidateSelection = {
    mode: 'ids';
    ids: string[];
} | {
    mode: 'filter';
    filter: StatementTxnFilter;
    limit: number;
};
/**
 * Reads the selected rows with everything eligibility needs. `lock` takes the
 * row locks; the preview reads without them. A missing or foreign id is
 * simply absent from the result.
 */
export declare function selectCandidates(client: PoolClient, companyId: string, selection: CandidateSelection, lock: boolean): Promise<PostingCandidate[]>;
/**
 * A SHARE lock on the statement parties a post depends on, in id order, so a
 * concurrent re-link, unlink or merge (which locks the party FOR UPDATE and then
 * counts posted rows) waits for this request and sees its rows.
 */
export declare function lockPartiesShared(client: PoolClient, companyId: string, ids: string[]): Promise<void>;
/** Party ids of a plain (unlocked) read, to lock before the rows (same order as assign: party, then rows). */
export declare function peekPartyIds(client: PoolClient, companyId: string, selection: CandidateSelection): Promise<string[]>;
export interface PostBatchRow {
    id: string;
    requestHash: string;
    result: unknown;
}
export declare function findBatchByKey(client: PoolClient, companyId: string, key: string): Promise<PostBatchRow | null>;
export declare function insertBatch(client: PoolClient, input: {
    id: string;
    companyId: string;
    key: string;
    requestHash: string;
    count: number;
    totalDebit: string;
    totalCredit: string;
    result: unknown;
    userId: string;
}): Promise<void>;
/** Sets the posting columns on the locked rows. Returns how many rows changed (must equal `links.length`). */
export declare function markPosted(client: PoolClient, companyId: string, links: Array<{
    txnId: string;
    voucherId: string;
}>, batchId: string, userId: string): Promise<number>;
export declare function markUnposted(client: PoolClient, companyId: string, ids: string[]): Promise<number>;
