import { type PurchaseDocType } from '@books/shared';
import type { TenancyContext } from '../../../common/context.js';
import type { PurchaseCtx } from '../purchase.types.js';
/**
 * T-1407: renders a purchase order or debit note to PDF. Gathers everything through the owning modules'
 * services, builds the print model, lays it out and hands the HTML to the local renderer (T-1307 lib).
 * Synchronous in the request. Bills do not print (Q-PUR-25 A).
 */
export interface PurchasePdfResult {
    pdf: Buffer;
    filename: string;
}
type PrintableType = Extract<PurchaseDocType, 'purchase_order' | 'debit_note'>;
export declare function renderPurchaseDocument(ctx: PurchaseCtx, tenancy: TenancyContext, docType: PrintableType, id: string, log: {
    debug: (obj: object, msg: string) => void;
}): Promise<PurchasePdfResult>;
export {};
