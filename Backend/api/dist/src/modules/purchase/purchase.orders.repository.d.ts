import type { PoolClient } from 'pg';
/**
 * T-1404: data access for purchase orders: the issue stamp, close and reopen stamps, the count of
 * live bills that take lines from an order, derived statuses and conversion candidates. Data
 * access only; every rule is in `purchase.orders.service.ts` and `purchase.conversions.service.ts`.
 * Every query filters `company_id`. Quantities stay decimal strings or `Decimal` (HANDOFF section
 * 9.7). "Live" means a document that is not discarded or voided (drafts count, as in
 * `purchase.links.ts`).
 */
/** Issue stamps (draft to issued). Returns the new version. */
export declare function markIssued(client: PoolClient, companyId: string, id: string, stamp: {
    number: string;
    seriesKey: string;
    seriesSeq: number;
    financialYearId: string;
    issuedBy: string;
    approvedBy: string;
    updatedBy: string;
}): Promise<number>;
export declare function setClosed(client: PoolClient, companyId: string, id: string, userId: string, reason: string | null): Promise<number>;
export declare function setReopened(client: PoolClient, companyId: string, id: string, userId: string): Promise<number>;
/** Numbers of the live bills that take lines from this order (a bill counts once; null = still a draft). */
export declare function listLiveBillNumbers(client: PoolClient, companyId: string, orderId: string): Promise<Array<string | null>>;
/**
 * D4: the derived status of issued purchase orders (`open`, `partial`, `billed`, `closed`),
 * computed in the read and never stored. `ids = null` covers every order in the company.
 * Orders that are not issued (draft, voided, discarded) have no derived status.
 */
export declare function derivedStatuses(client: PoolClient, companyId: string, ids: string[] | null): Promise<Map<string, string>>;
export interface CandidateRow {
    id: string;
    number: string | null;
    date: string;
    placeOfSupply: string;
    lines: Array<{
        lineId: string;
        lineNo: number;
        item: {
            id: string;
            name: string;
        };
        quantity: string;
        remaining: string;
    }>;
}
/** D7: the issued, open orders of a supplier, with the remaining quantity per line; an order with nothing left is left out. */
export declare function listCandidates(client: PoolClient, companyId: string, supplierId: string): Promise<CandidateRow[]>;
