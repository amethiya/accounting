import type { SalesDocType } from '@books/shared';
import type { PoolClient } from 'pg';
/**
 * T-1304: data access for quotations, sales orders and delivery challans: the issue stamp,
 * outcome, close and reopen stamps, live-target counts, derived statuses and conversion
 * candidates. Data access only; every rule is in `sales.orders.service.ts` and
 * `sales.conversions.service.ts`. Every query filters `company_id`. Quantities stay decimal
 * strings or `Decimal` (HANDOFF section 9.7). "Live" means a document that is not discarded or voided
 * (drafts count, as in `sales.links.ts`).
 */
/** Issue stamps (draft to issued). A quotation starts its outcome at `open`. Returns the new version. */
export declare function markIssued(client: PoolClient, companyId: string, id: string, stamp: {
    number: string;
    seriesKey: string;
    seriesSeq: number;
    financialYearId: string;
    issuedBy: string;
    approvedBy: string;
    updatedBy: string;
}): Promise<number>;
export declare function setOutcome(client: PoolClient, companyId: string, id: string, outcome: 'open' | 'accepted' | 'declined', userId: string): Promise<number>;
export declare function setClosed(client: PoolClient, companyId: string, id: string, userId: string, reason: string | null): Promise<number>;
export declare function setReopened(client: PoolClient, companyId: string, id: string, userId: string): Promise<number>;
/** Live documents that take lines from this one, counted per document type (a document counts once). */
export declare function countLiveTargets(client: PoolClient, companyId: string, documentId: string): Promise<Array<{
    docType: SalesDocType;
    count: number;
}>>;
/**
 * D5: the derived status of issued quotations, orders and challans, computed in the read and never stored.
 * `ids = null` covers every document of the type in the company. `today` is the company date (IST).
 * Documents that are not issued (draft, voided, discarded) have no derived status.
 */
export declare function derivedStatuses(client: PoolClient, companyId: string, docType: SalesDocType, ids: string[] | null, today: string): Promise<Map<string, string>>;
export interface CandidateRow {
    id: string;
    docType: SalesDocType;
    number: string | null;
    date: string;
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
/**
 * D9: the issued sources of the given types for a customer, with the remaining quantity per line.
 * Closed orders and declined quotations are left out, and so is a document with nothing left.
 */
export declare function listCandidates(client: PoolClient, companyId: string, customerId: string, sourceTypes: readonly SalesDocType[]): Promise<CandidateRow[]>;
