import { type OrderCloseBody, type QuotationOutcomeBody, type SalesDocType, type SalesIssue, type SalesVoidBody } from '@books/shared';
import type { SalesCtx, SalesTypeSpec } from './sales.types.js';
/**
 * T-1304: the edges for quotations, sales orders and delivery challans on top of the generic core:
 * issue (D2), challan stock (D4), quotation outcome (D6), close and reopen (D7) and void. These
 * three types post nothing to the books (no voucher is ever written here); only a challan writes
 * stock, through `inventoryService.recordMovements`, the one writer of the stock ledger.
 */
export declare const QUOTATION_SPEC: SalesTypeSpec;
export declare const SALES_ORDER_SPEC: SalesTypeSpec;
/** A challan shows value and tax (Rule 55), so it is a GST document: the company needs its GSTIN to issue one. */
export declare const CHALLAN_SPEC: SalesTypeSpec;
export declare const ORDER_SPECS: Readonly<Record<'quotation' | 'sales_order' | 'delivery_challan', SalesTypeSpec>>;
export declare function specOf(type: SalesDocType): SalesTypeSpec;
/** The company feature behind the type must be on (create and convert); an existing document stays readable when it is off. */
export declare function assertFeature(ctx: SalesCtx, spec: SalesTypeSpec): Promise<void>;
/** A challan needs the company GSTIN already when it is created (D1). */
export declare function assertCanCreate(ctx: SalesCtx, spec: SalesTypeSpec): Promise<void>;
/**
 * D2: issue a draft. Sequence, all in the request transaction: lock, state and version, source
 * locks, validation (an over-conversion blocks, T-1302 D9), date and financial year, number,
 * stock (challan only), status. Any failure rolls back everything, including the number. The caller
 * (controller or review adapter) has already checked the permission key and the gates.
 */
export declare function issue(ctx: SalesCtx, spec: SalesTypeSpec, id: string, body: {
    expectedVersion: number;
}): Promise<{
    warnings: SalesIssue[];
}>;
/**
 * Void an issued document (the number stays in the series). Refused while any live document takes
 * lines from it (D4, D7). A challan also voids its stock movements (the movement date must be open).
 * The caller checked `sales.delete` and the practice-control gate.
 */
export declare function voidDocument(ctx: SalesCtx, spec: SalesTypeSpec, id: string, body: SalesVoidBody): Promise<{
    warnings: SalesIssue[];
}>;
/**
 * D6: accept, decline or reopen a quotation (`open`). An issued quotation only; one that has live
 * targets cannot be declined. Converting sets `accepted` by itself (conversions service).
 */
export declare function setQuotationOutcome(ctx: SalesCtx, id: string, body: QuotationOutcomeBody): Promise<void>;
/** D7: close an issued sales order (the customer cancelled it half-way). */
export declare function closeOrder(ctx: SalesCtx, id: string, body: OrderCloseBody): Promise<void>;
/** D7: reopen a closed sales order. */
export declare function reopenOrder(ctx: SalesCtx, id: string, body: OrderCloseBody): Promise<void>;
