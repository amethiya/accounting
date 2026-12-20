import type { PoolClient } from 'pg';
import type { InwardDocument } from '../purchase/purchase.gst.service.js';
/**
 * T-1906 D1 - the gst module's read-only window onto posted expenses, returned in the same shape as purchase
 * documents. The vendor GSTIN is the snapshot taken at posting, else the party's. Never recomputes tax.
 */
export interface ExpensesGstCtx {
    client: PoolClient;
    companyId: string;
}
export declare function listInwardDocuments(ctx: ExpensesGstCtx, range: {
    from: string;
    to: string;
}): Promise<InwardDocument[]>;
export declare function listUnmatchedCandidates(ctx: ExpensesGstCtx, range: {
    from: string;
    to: string;
}): Promise<InwardDocument[]>;
