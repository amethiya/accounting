import type { AllocationEffect, AllocationReleaseReason, AllocationTargetType } from '@books/shared';
import type { PoolClient } from 'pg';
/**
 * T-4203 data access for `voucher_settlements` and the on-account Banking documents: plain SQL through the caller's
 * client, every statement filtering `company_id` on top of forced RLS (HANDOFF section 9.8). No business logic.
 * Voucher facts (lines, numbers) come from accounting's public reads, never from its tables (section 3.1).
 */
export interface SettlementRow {
    id: string;
    voucherId: string;
    partyId: string;
    side: 'credit' | 'debit';
    lineNo: number;
    targetType: AllocationTargetType;
    targetId: string;
    amount: string;
    effect: AllocationEffect;
    releasedAt: string | null;
    releaseReason: AllocationReleaseReason | null;
}
/** Sum of live matches per voucher. */
export declare function sumLiveByVoucher(client: PoolClient, companyId: string, voucherIds: string[]): Promise<Map<string, string>>;
export declare function listLive(client: PoolClient, companyId: string, voucherId: string): Promise<SettlementRow[]>;
export declare function listReleased(client: PoolClient, companyId: string, voucherId: string, limit: number): Promise<SettlementRow[]>;
export interface SettlementWrite {
    targetType: AllocationTargetType;
    targetId: string;
    amount: string;
    effect: AllocationEffect;
}
export declare function insertSettlements(client: PoolClient, companyId: string, voucher: {
    id: string;
    partyId: string;
    side: 'credit' | 'debit';
    lineNo: number;
}, rows: readonly SettlementWrite[], userId: string): Promise<void>;
/** Releases the given live rows (rows are never deleted, HANDOFF section 9.10). */
export declare function releaseSettlements(client: PoolClient, companyId: string, ids: string[], reason: AllocationReleaseReason, userId: string): Promise<void>;
/** Live voucher matches of the given targets, for the payments panel. */
export declare function listLiveByTargets(client: PoolClient, companyId: string, targetType: AllocationTargetType, targetIds: string[]): Promise<Array<{
    targetId: string;
    voucherId: string;
    side: 'credit' | 'debit';
    amount: string;
    effect: AllocationEffect;
}>>;
/** Live voucher matches of one target: how many and the earliest one's voucher (the void guard's message). */
export declare function countLiveByTarget(client: PoolClient, companyId: string, targetType: AllocationTargetType, targetId: string): Promise<{
    count: number;
    firstVoucherId: string | null;
}>;
export interface BankingOnAccountRow {
    id: string;
    voucherId: string;
    number: string | null;
    date: string;
    docType: 'receipt' | 'payment';
    partyId: string;
    amount: string;
    allocatedTotal: string;
    onAccountAmount: string;
    narration: string | null;
}
/** Posted Banking receipts and payments of a party counterparty that still have an amount on account. */
export declare function listBankingOnAccount(client: PoolClient, companyId: string, filter: {
    partyId?: string | undefined;
    from?: string | undefined;
    to?: string | undefined;
    onlyUnsettled: boolean;
}): Promise<BankingOnAccountRow[]>;
