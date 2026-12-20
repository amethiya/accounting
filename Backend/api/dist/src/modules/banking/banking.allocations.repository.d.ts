import type { AllocationEffect, AllocationTargetType, BankingDocType, BankingInstrument } from '@books/shared';
import type { PoolClient } from 'pg';
/**
 * T-1602 data access for `banking_allocations` reads: plain SQL through the caller's client, every statement
 * filtering `company_id` on top of forced RLS (HANDOFF section 9.8). No business logic. Only the banking module
 * touches these tables (section 3.1). Writing allocations arrives with T-1603.
 */
export interface AllocationSums {
    /** Live allocations of posted documents, effect `settle`. */
    settled: string;
    /** Live allocations of posted documents, effect `refund`. */
    refunded: string;
    /** Live allocations of drafts (and submissions, which are drafts): shown, never subtracted (Q-BNK-14 A). */
    pending: string;
}
export declare const ZERO_SUMS: AllocationSums;
/**
 * Per target: the live allocation sums. `excludeDocumentId`'s own allocations do not count as pending, so the
 * edit form of a draft shows its own amounts as editable. A `bounced` or `voided` document's allocations are
 * released (`released_at` set) and never counted.
 */
export declare function sumLiveAllocations(client: PoolClient, companyId: string, targetType: AllocationTargetType, targetIds: string[], excludeDocumentId: string | null): Promise<Map<string, AllocationSums>>;
export interface TargetAllocationRow {
    targetId: string;
    documentId: string;
    docType: BankingDocType;
    number: string | null;
    date: string;
    amount: string;
    effect: AllocationEffect;
    state: 'posted' | 'pending' | 'bounced';
    instrument: BankingInstrument;
    chequeNumber: string | null;
}
/** The live allocations (posted and pending) of the given targets with their banking document, for the payments panel. Allocations released by a bounce stay listed with state 'bounced' (never counted in the balance; T-1606). */
export declare function listTargetAllocations(client: PoolClient, companyId: string, targetType: AllocationTargetType, targetIds: string[]): Promise<TargetAllocationRow[]>;
/** D6: live allocations of posted banking documents against one target: how many, and the first document's number. */
export declare function countPostedAllocations(client: PoolClient, companyId: string, targetType: AllocationTargetType, targetId: string): Promise<{
    count: number;
    firstNumber: string | null;
}>;
/** D5: a transaction-scoped advisory lock on one key (released at commit or rollback). */
export declare function advisoryXactLock(client: PoolClient, key: string): Promise<void>;
/** Today in the company's calendar (Asia/Kolkata, as the other modules). */
export declare function today(client: PoolClient): Promise<string>;
/** T-4202: the live matches (`voucher_settlements`) of one voucher: target type and id only; numbers come from the owners. */
export declare function listLiveVoucherSettlementTargets(client: PoolClient, companyId: string, voucherId: string): Promise<Array<{
    targetType: AllocationTargetType;
    targetId: string;
}>>;
/**
 * T-1710 D1: the settled and refunded sums of targets AS AT a date. A document counts when it is dated on or before
 * `asOf` and is either live-posted now, or was bounced after `asOf` (its money was in the books on that date). Live
 * `voucher_settlements` matches (T-4203 D6) count by their voucher's date, as they do in `sumLiveAllocations`.
 * Without `targetIds` every target of the type is covered. Drafts never count (Q-BNK-14 A).
 */
export declare function sumAllocationsAsOf(client: PoolClient, companyId: string, targetType: AllocationTargetType, asOf: string, targetIds: string[] | null): Promise<Map<string, {
    settled: string;
    refunded: string;
}>>;
/** T-1710 D1: whether the company has ever reallocated a posted document's allocations (as-at figures then use the current targets). */
export declare function hasReallocations(client: PoolClient, companyId: string): Promise<boolean>;
