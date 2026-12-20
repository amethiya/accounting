import { type SettlementBase, type SettlementBaseFilter, type SalesIssue, type SalesPostBody, type SalesVoidBody } from '@books/shared';
import type { SalesCtx, SalesTypeSpec } from './sales.types.js';
import './sales.posting.js';
/**
 * T-1302: the invoice edges on top of the generic core: direct post (D5), void (D8) and copy
 * (D11). The only writers of a sales voucher and of `sale_out` stock are here, both through the
 * single posting paths (`accountingService.postVoucher`, `inventoryService.recordMovements`).
 */
export declare const INVOICE_SPEC: SalesTypeSpec;
/**
 * D5: post a draft. Sequence, all in the request transaction: lock, state and version, validate,
 * date and financial year, number, voucher, stock, status. Any failure rolls back everything,
 * including the number. The caller (controller) has already checked `sales.approve`, the
 * direct-post gate and `confirmed: true`.
 */
export declare function post(ctx: SalesCtx, id: string, body: Pick<SalesPostBody, 'expectedVersion'>): Promise<{
    warnings: SalesIssue[];
}>;
/**
 * D8: void (cancel) a posted invoice. The voucher and the stock movements are voided, the number
 * stays in the series. The caller checked `sales.delete` and the practice-control gate.
 */
export declare function voidInvoice(ctx: SalesCtx, id: string, body: SalesVoidBody): Promise<{
    warnings: SalesIssue[];
}>;
/**
 * D11: a new draft dated today with the source's customer, header fields and lines (item,
 * description, quantity, rate, discount, tax rate), no links and no number. Items, tax rates and
 * the customer are re-resolved, so an inactive one refuses the copy with its reason and line.
 */
export declare function copyInvoice(ctx: SalesCtx, id: string): Promise<{
    id: string;
}>;
/**
 * T-1602 D1: read-only settlement base figures of invoices for banking (the owner of the tables answers; banking
 * never reads them). Company-scoped through the caller's client. See `SettlementBase`.
 */
export declare function listInvoicesForSettlement(ctx: SalesCtx, filter: SettlementBaseFilter): Promise<SettlementBase[]>;
