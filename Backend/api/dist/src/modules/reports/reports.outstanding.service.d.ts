import { type AllocationTargetType, type DueDatesQuery, type DueDatesResponse, type OutstandingBasis, type OutstandingBillRow, type OutstandingQuery, type OutstandingResponse, type OutstandingSide, type SettlementStatus } from '@books/shared';
import type { ReportCtx } from './reports.types.js';
export interface OpenItem {
    targetType: AllocationTargetType;
    targetId: string;
    number: string | null;
    date: string;
    dueDate: string | null;
    partyId: string;
    partyName: string;
    partyAmount: string;
    adjustments: string;
    settled: string;
    refunded: string;
    /** Signed: below zero is a credit (refund due). Never zero in a returned item. */
    balance: string;
    status: SettlementStatus;
}
/**
 * D1: the open items of a side as at `asOf` (T-1601 D5 with every input cut at the date). Returns only items whose
 * balance is not zero: a credit stays, negative. Also the entry point T-1711 (party statement) and T-1712
 * (reminders) read.
 */
export declare function openItemsAsOf(ctx: ReportCtx, args: {
    side: OutstandingSide;
    asOf: string;
    partyIds?: string[] | undefined;
}): Promise<OpenItem[]>;
export declare function billRowOf(item: OpenItem, asOf: string, basis: OutstandingBasis): OutstandingBillRow;
/** `GET /reports/receivables` and `/reports/payables` (D6, D7). */
export declare function outstanding(ctx: ReportCtx, side: OutstandingSide, q: OutstandingQuery): Promise<OutstandingResponse>;
/** `GET /reports/due-dates`: open items grouped by due date, with the overdue block first, as at today. */
export declare function dueDates(ctx: ReportCtx, q: DueDatesQuery): Promise<DueDatesResponse>;
