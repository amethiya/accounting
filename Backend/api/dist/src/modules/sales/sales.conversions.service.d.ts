import { type ConversionBody, type ConversionCandidatesQuery, type ConversionCandidatesView, type ConversionTargetType, type SalesIssue } from '@books/shared';
import type { SalesCtx } from './sales.types.js';
export declare function convert(ctx: SalesCtx, body: ConversionBody): Promise<{
    id: string;
    targetType: ConversionTargetType;
    warnings: SalesIssue[];
}>;
/** D9: the issued sources convertible into `targetType` for the customer, with the remaining quantity per line. */
export declare function candidates(ctx: SalesCtx, query: ConversionCandidatesQuery): Promise<ConversionCandidatesView>;
