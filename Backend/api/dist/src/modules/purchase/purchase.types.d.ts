import type { PurchaseDocType, PurchaseIssue } from '@books/shared';
import type { ReviewCtx } from '../review/review.types.js';
/**
 * T-1401: every purchase service function runs in the CALLER's transaction through `ctx.client`
 * (already carrying the company session variables) and never begins, commits or rolls back. The
 * context is the review engine's (`ReviewCtx`), as for sales: the client, the company, the actor,
 * how the caller was admitted and the admitting assignment's permission set.
 */
export type PurchaseCtx = ReviewCtx;
/**
 * T-1402 D1: what differs between purchase document types. The generic core in
 * `purchase.documents.service.ts` takes one of these; T-1404 and T-1405 supply theirs.
 */
export interface PurchaseTypeSpec {
    docType: PurchaseDocType;
    /** Number-series key (`PURCHASE_SERIES_KEY`). */
    seriesKey: string;
    /** Company feature that must be on, or null (bills and debit notes are always on). */
    feature: string | null;
    /** Which header-only fields this type takes. */
    headerFields: {
        supplierBill: boolean;
        dueDate: boolean;
        purchaseLedger: boolean;
        orderFields: boolean;
    };
    /** The total must be above zero (bills and debit notes). */
    requiresPositiveTotal: boolean;
    /** Voucher direction for a posting type (D6); null for a type that posts nothing. */
    direction: 'purchase' | 'return' | null;
    /** The stock movement a posting writes (D7), or null. */
    stock: {
        kind: 'purchase_in' | 'purchase_return_out';
        direction: 'in' | 'out';
    } | null;
    /** The review-engine document type, also the key of the stock and voucher source. */
    reviewType: string;
    /** Type-specific validation; adds to the shared one. */
    validate?: (ctx: PurchaseCtx, header: unknown, mode: 'draft' | 'post') => Promise<{
        blocking: PurchaseIssue[];
        warnings: PurchaseIssue[];
    }>;
}
/** Extra header values a type's body carries on top of `purchaseHeaderInput`. */
export interface PurchaseExtraHeader {
    supplierBillNumber?: string | null | undefined;
    supplierBillDate?: string | null | undefined;
    supplierBillTotal?: string | null | undefined;
    dueDate?: string | null | undefined;
    purchaseLedgerId?: string | null | undefined;
    expectedDate?: string | null | undefined;
    terms?: string | null | undefined;
}
