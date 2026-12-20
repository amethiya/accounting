import type { PurchaseConversionBody, PurchaseConversionCandidatesQuery, PurchaseConversionCandidatesView, PurchaseIssue } from '@books/shared';
import type { PurchaseCtx } from './purchase.types.js';
export declare function convert(ctx: PurchaseCtx, body: PurchaseConversionBody): Promise<{
    id: string;
    warnings: PurchaseIssue[];
}>;
/** D7: the issued, open orders of the supplier, with the remaining quantity per line. */
export declare function candidates(ctx: PurchaseCtx, query: PurchaseConversionCandidatesQuery): Promise<PurchaseConversionCandidatesView>;
