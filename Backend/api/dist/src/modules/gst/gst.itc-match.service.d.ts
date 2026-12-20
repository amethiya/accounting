import { type GstItcBasis, type ItcCandidate, type ItcCandidateQuery, type ItcHeads, type ItcMatchListResponse, type ItcMatchQuery, type ItcMatchRow, type ItcMatchSummaryView, type SetItcDecisionBody } from '@books/shared';
import type { GstCtx } from './gst.types.js';
export interface ItcForPeriod {
    period: string;
    basis: GstItcBasis;
    /** True when the setting says `matched_2b` but no 2B is uploaded, so the books figure is used. */
    fallback: boolean;
    fallbackReason: 'no_2b_uploaded' | null;
    claimable: ItcHeads;
    deferred: ItcHeads;
    portalOnly: ItcHeads;
    deferredDocuments: Array<{
        documentType: string;
        id: string;
        number: string | null;
    }>;
    /** T-1907 (additive): tax on the ineligible and reversal lines of the documents whose credit is claimed (signed: debit notes negative). Goes to 4A(5) and back out at 4B(1). */
    blockedAndReversal: ItcHeads;
    /** T-1907 (additive): eligible credit of documents past the ITC deadline (not claimed), and how many documents. */
    pastDeadline: ItcHeads;
    pastDeadlineCount: number;
}
/** Exported for T-1907 (GSTR-3B Table 4). Company-scoped through `ctx`; works with or without an uploaded 2B. */
export declare function getItcForPeriod(ctx: GstCtx, period: string): Promise<ItcForPeriod>;
/** T-1908 D2: the 2B row keys whose credit the period's claimable figure rests on (matched or manually matched, ITC available). */
export declare function claimedRowKeys(ctx: GstCtx, period: string): Promise<string[]>;
export declare function getSummary(ctx: GstCtx, period: string): Promise<ItcMatchSummaryView>;
export declare function list(ctx: GstCtx, q: ItcMatchQuery): Promise<ItcMatchListResponse>;
export declare function listCandidates(ctx: GstCtx, q: ItcCandidateQuery): Promise<{
    items: ItcCandidate[];
}>;
export declare function setDecision(ctx: GstCtx, rowKey: string, body: SetItcDecisionBody): Promise<ItcMatchRow>;
export declare function clearDecision(ctx: GstCtx, rowKey: string): Promise<ItcMatchRow>;
