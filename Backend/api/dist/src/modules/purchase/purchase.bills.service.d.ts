import { type SettlementBase, type SettlementBaseFilter, type PurchaseIssue, type PurchaseVoidBody } from '@books/shared';
import type { PurchaseCtx, PurchaseTypeSpec } from './purchase.types.js';
import './purchase.posting.js';
/**
 * T-1402: the bill edges on top of the generic core: direct post (D5) and void (D8). The only
 * writers of a purchase voucher and of `purchase_in` stock are here, both through the single
 * posting paths (`accountingService.postVoucher`, `inventoryService.recordMovements`).
 */
export declare const BILL_SPEC: PurchaseTypeSpec;
/**
 * D5: post a draft. Sequence, all in the request transaction: lock, state and version, validate,
 * date and financial year, number, voucher, stock, status. Any failure rolls back everything,
 * including the number. The caller (controller) has already checked `purchase.approve`, the
 * direct-post gate and `confirmed: true`.
 */
export declare function post(ctx: PurchaseCtx, id: string, body: {
    expectedVersion: number;
}): Promise<{
    warnings: PurchaseIssue[];
}>;
/**
 * D8: void (cancel) a posted bill. The voucher and the stock movements are voided, the number
 * stays in the series, and the supplier bill number is free for re-entry. The caller checked
 * `purchase.delete` and the practice-control gate.
 */
export declare function voidBill(ctx: PurchaseCtx, id: string, body: PurchaseVoidBody): Promise<{
    warnings: PurchaseIssue[];
}>;
/** T-1602 D1: read-only settlement base figures of bills for banking. See `SettlementBase`. */
export declare function listBillsForSettlement(ctx: PurchaseCtx, filter: SettlementBaseFilter): Promise<SettlementBase[]>;
