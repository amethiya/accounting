import { type AllocationEffect, type AllocationInput, type AllocationTargetType, type BankingIssue, type OpenItemsQuery, type OpenItemsResponse, type SettlementStatus, type SettlementView } from '@books/shared';
import type { BankingCtx } from './banking.types.js';
export interface TargetState {
    targetType: AllocationTargetType;
    id: string;
    number: string | null;
    date: string;
    dueDate: string | null;
    partyId: string;
    partyName: string;
    docStatus: string;
    partyAmount: string;
    adjustments: string;
    settled: string;
    refunded: string;
    pendingAllocated: string;
    /** Signed: below zero is a credit (refund due). */
    balance: string;
    status: SettlementStatus;
}
/**
 * D3: what each document type does to each kind of target. A receipt settles sales invoices and refunds a credit
 * on purchase bills and payable expenses; a payment is the mirror (Q-BNK-12 A). A contra takes no allocations.
 */
export declare function allowedTargets(docType: 'receipt' | 'payment'): Readonly<Record<AllocationTargetType, AllocationEffect>>;
export interface TargetRef {
    targetType: AllocationTargetType;
    targetId: string;
}
/**
 * D5: advisory transaction locks on `(company, target type, target id)`, taken in sorted order (no deadlock
 * between two postings with overlapping targets), held to the end of the caller's transaction, before balances
 * are recomputed. No row lock on another module's table.
 */
export declare function lockTargets(ctx: Pick<BankingCtx, 'client' | 'companyId'>, targets: readonly TargetRef[]): Promise<void>;
export interface AllocatingDocument {
    /** The banking document being saved or posted; its own pending rows do not count as "elsewhere". Absent on create. */
    id?: string | undefined;
    docType: 'receipt' | 'payment';
    partyId: string;
    amount: string;
}
export interface ResolvedAllocation {
    lineNo: number;
    targetType: AllocationTargetType;
    targetId: string;
    targetNumber: string;
    targetDate: string;
    effect: AllocationEffect;
    amount: string;
    /** The target's balance when validated (signed). */
    currentBalance: string;
    status: SettlementStatus;
}
export interface ValidatedAllocations {
    rows: ResolvedAllocation[];
    warnings: BankingIssue[];
}
/**
 * D4: resolves each target through its owner (missing -> `not_found`; draft, voided or discarded -> `not_posted`;
 * another party's -> `other_party`; wrong sign for the document type -> `wrong_direction`; repeated -> `duplicate`),
 * derives `effect`, and checks the total against the document amount. `save` mode: an amount above the balance is
 * a warning and allocations pending on other drafts are warned about; `post` mode: the targets are locked first
 * and an amount above the balance is blocking.
 */
export declare function validateAllocations(ctx: BankingCtx, doc: AllocatingDocument, allocations: readonly AllocationInput[], opts: {
    mode: 'save' | 'post';
}): Promise<ValidatedAllocations>;
/** #1: what one party owes per document (and is owed), oldest due first, zero balances omitted. */
export declare function getOpenItems(ctx: BankingCtx, query: OpenItemsQuery): Promise<OpenItemsResponse>;
/**
 * #2-#4: the payments panel of the given documents. Unknown, other-company, draft and voided ids are absent
 * (never an error); the owner's company-scoped query is the tenant boundary.
 */
export declare function getSettlements(ctx: BankingCtx, targetType: AllocationTargetType, ids: string[]): Promise<SettlementView[]>;
/** T-4203 D7: the number of one target (invoice, bill or expense) through its owner, for messages. Empty when unknown. */
export declare function targetNumberOf(ctx: BankingCtx, targetType: AllocationTargetType, targetId: string): Promise<string>;
/** T-1710 D2: settled and refunded sums per target as at a date (see the repository for the cut rules). Read-only. */
export declare function allocationTotalsAsOf(ctx: Pick<BankingCtx, 'client' | 'companyId'>, args: {
    targetType: AllocationTargetType;
    asOf: string;
    targetIds?: string[];
}): Promise<Map<string, {
    settled: string;
    refunded: string;
}>>;
/** T-1710 D1: does the company have reallocations (as-at replay then uses current targets)? */
export declare function companyHasReallocations(ctx: Pick<BankingCtx, 'client' | 'companyId'>): Promise<boolean>;
