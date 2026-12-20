import type { AllocationEffect, AllocationReleaseReason, AllocationTargetType, BankingCounterpartyKind, BankingDocStatus, BankingDocType, BankingInstrument, BankingOrigin } from '@books/shared';
import type { PoolClient } from 'pg';
/**
 * T-1603 data access for `banking_documents` and `banking_allocations` writes and document reads: plain SQL through
 * the caller's client, every statement filtering `company_id` on top of forced RLS (HANDOFF section 9.8). No business
 * logic. Only the banking module touches these tables (section 3.1). Column names come from the closed lists below,
 * never from input.
 */
export interface HeaderRow {
    id: string;
    docType: BankingDocType;
    status: BankingDocStatus;
    origin: BankingOrigin;
    version: number;
    number: string | null;
    seriesKey: string | null;
    seriesSeq: string | null;
    financialYearId: string | null;
    date: string;
    cashBankLedgerId: string;
    contraToLedgerId: string | null;
    counterpartyKind: BankingCounterpartyKind | null;
    partyId: string | null;
    counterpartyLedgerId: string | null;
    counterpartyName: string | null;
    amount: string;
    allocatedTotal: string;
    onAccountAmount: string;
    instrument: BankingInstrument;
    instrumentReference: string | null;
    chequeNumber: string | null;
    chequeDate: string | null;
    chequeBank: string | null;
    presentedOn: string | null;
    bouncedOn: string | null;
    bounceReason: string | null;
    bounceCharges: string | null;
    bounceChargesLedgerId: string | null;
    bounceVoucherId: string | null;
    reference: string | null;
    narration: string | null;
    statementTxnId: string | null;
    voucherId: string | null;
    postedBy: string | null;
    postedAt: string | null;
    approvedBy: string | null;
    voidedAt: string | null;
    voidReason: string | null;
    idempotencyKey: string | null;
    idempotencyHash: string | null;
    createdBy: string;
    createdAt: string;
}
/** The header; `lock` takes `FOR UPDATE` (the one row lock of every post, void and reallocation). */
export declare function findHeader(client: PoolClient, companyId: string, id: string, lock?: boolean): Promise<HeaderRow | null>;
export declare function findByIdempotencyKey(client: PoolClient, companyId: string, key: string): Promise<HeaderRow | null>;
/** Serialises same-key requests inside the transaction (the voucher engine's D18 pattern). */
export declare function lockIdempotencyKey(client: PoolClient, companyId: string, key: string): Promise<void>;
export declare function today(client: PoolClient): Promise<string>;
export declare function listUserNames(client: PoolClient, ids: string[]): Promise<Map<string, string>>;
export interface ListFilter {
    docType: BankingDocType;
    status?: BankingDocStatus | undefined;
    partyId?: string | undefined;
    counterpartyLedgerId?: string | undefined;
    cashBankLedgerId?: string | undefined;
    /** Contra list: matches either side (from or to). */
    eitherLedgerId?: string | undefined;
    instrument?: BankingInstrument | undefined;
    origin?: BankingOrigin | undefined;
    /** T-1603 D11: the Sales User sees only the documents they created. */
    createdBy?: string | undefined;
    onAccount?: boolean | undefined;
    from?: string | undefined;
    to?: string | undefined;
    search?: string | undefined;
    onlyIds?: string[] | undefined;
    sort: 'date' | 'number' | 'amount';
    order: 'asc' | 'desc';
    page: number;
    pageSize: number;
}
export declare function listHeaders(client: PoolClient, companyId: string, f: ListFilter): Promise<{
    rows: HeaderRow[];
    total: number;
}>;
export interface HeaderWrite {
    date: string;
    cashBankLedgerId: string;
    /** Contra only: the debited ledger (the "to" side); null for receipts and payments. */
    contraToLedgerId: string | null;
    /** Null for a contra (no counterparty). */
    counterpartyKind: BankingCounterpartyKind | null;
    partyId: string | null;
    counterpartyLedgerId: string | null;
    counterpartyName: string | null;
    amount: string;
    allocatedTotal: string;
    onAccountAmount: string;
    instrument: BankingInstrument;
    instrumentReference: string | null;
    chequeNumber: string | null;
    chequeDate: string | null;
    chequeBank: string | null;
    reference: string | null;
    narration: string | null;
}
export declare function insertHeader(client: PoolClient, companyId: string, docType: BankingDocType, w: HeaderWrite, extra: {
    createdBy: string;
    origin: BankingOrigin;
    idempotencyKey?: string;
    idempotencyHash?: string;
    statementTxnId?: string;
}): Promise<string>;
/** Replaces the editable fields of a draft and bumps the version. */
export declare function updateDraftHeader(client: PoolClient, companyId: string, id: string, w: HeaderWrite, userId: string): Promise<void>;
export declare function markDiscarded(client: PoolClient, companyId: string, id: string, userId: string): Promise<void>;
export interface PostedWrite {
    number: string;
    seriesKey: string;
    financialYearId: string;
    voucherId: string;
    postedBy: string;
    approvedBy: string;
    /** Null for a contra. */
    counterpartyName: string | null;
}
export declare function markPosted(client: PoolClient, companyId: string, id: string, w: PostedWrite): Promise<void>;
export declare function markVoided(client: PoolClient, companyId: string, id: string, userId: string, reason: string): Promise<void>;
/** T-1606 D4: a posted cheque document becomes `bounced`; the stored totals mirror the released allocations (nothing allocated, all on account). */
export declare function markBounced(client: PoolClient, companyId: string, id: string, w: {
    bouncedOn: string;
    reason: string;
    charges: string | null;
    chargesLedgerId: string | null;
    voucherId: string;
}, userId: string): Promise<void>;
/** Reallocation of a posted document: the totals only; the voucher is untouched (D7). */
export declare function updateTotals(client: PoolClient, companyId: string, id: string, totals: {
    allocatedTotal: string;
    onAccountAmount: string;
}, userId: string): Promise<void>;
export interface AllocationRow {
    id: string;
    lineNo: number;
    targetType: AllocationTargetType;
    targetId: string;
    targetNumber: string;
    targetDate: string;
    effect: AllocationEffect;
    amount: string;
    releasedAt: string | null;
    releaseReason: AllocationReleaseReason | null;
}
export interface AllocationWrite {
    lineNo: number;
    targetType: AllocationTargetType;
    targetId: string;
    targetNumber: string;
    targetDate: string;
    effect: AllocationEffect;
    amount: string;
}
export declare function insertAllocations(client: PoolClient, companyId: string, documentId: string, rows: readonly AllocationWrite[], userId: string): Promise<void>;
export declare function listLiveAllocations(client: PoolClient, companyId: string, documentId: string): Promise<AllocationRow[]>;
/** Newest release first, at most `limit` (the posted document's history, D1). */
export declare function listReleasedAllocations(client: PoolClient, companyId: string, documentId: string, limit: number): Promise<AllocationRow[]>;
/** Releases every live allocation of the document (rows are never deleted, section 9.10). */
export declare function releaseLiveAllocations(client: PoolClient, companyId: string, documentId: string, reason: AllocationReleaseReason, userId: string): Promise<void>;
export interface ChequeMatch {
    id: string;
    number: string | null;
}
/** A received cheque (receipt) with the same party, cheque number and bank on another live document (draft or posted). */
export declare function findReceivedChequeDuplicates(client: PoolClient, companyId: string, f: {
    partyId: string;
    chequeNumber: string;
    chequeBank: string | null;
    excludeId: string;
}): Promise<ChequeMatch[]>;
/** An issued cheque leaf (payment or contra) already posted from the same bank ledger (the unique index's twin, for the friendly error). */
export declare function findIssuedChequeUsed(client: PoolClient, companyId: string, f: {
    cashBankLedgerId: string;
    chequeNumber: string;
    excludeId: string;
}): Promise<ChequeMatch | null>;
/** D6: a live reconciliation match covering the voucher (written by T-1607; empty until then). */
export declare function findLiveMatchForVoucher(client: PoolClient, companyId: string, voucherId: string): Promise<{
    matchId: string;
    clearedOn: string;
} | null>;
/** D2: of these documents, the ones whose voucher a live reconciliation match covers (a cheque that has cleared). */
export declare function listClearedDocumentIds(client: PoolClient, companyId: string, ids: string[], staleMatchIds?: string[]): Promise<string[]>;
