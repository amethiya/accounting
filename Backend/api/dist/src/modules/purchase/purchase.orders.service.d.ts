import { type PurchaseIssue, type PurchaseOrderCloseBody, type PurchaseVoidBody } from '@books/shared';
import type { PurchaseCtx, PurchaseTypeSpec } from './purchase.types.js';
/**
 * T-1404: the purchase order edges on top of the generic core: issue (D2), close and reopen (D5)
 * and void. A purchase order posts nothing to the books and moves no stock (Q-PUR-15 A: the bill is
 * the goods receipt), so nothing here writes a voucher or a stock movement.
 */
export declare const PURCHASE_ORDER_SPEC: PurchaseTypeSpec;
/** The company feature behind the type must be on (create and convert-from); an existing order stays readable when it is off. */
export declare function assertFeature(ctx: PurchaseCtx): Promise<void>;
/**
 * D2: issue a draft. Sequence, all in the request transaction: lock, state and version, validation,
 * date and financial year, number, status. Any failure rolls back everything, including the number.
 * The caller (controller or review adapter) has already checked the permission key and the gates.
 */
export declare function issue(ctx: PurchaseCtx, id: string, body: {
    expectedVersion: number;
}): Promise<{
    warnings: PurchaseIssue[];
}>;
/**
 * Void an issued order (the number stays in the series). Refused while any live bill takes lines
 * from it (D5). The caller checked `purchase.delete` and the practice-control gate.
 */
export declare function voidOrder(ctx: PurchaseCtx, id: string, body: PurchaseVoidBody): Promise<void>;
/** D5: close an issued order (the supplier will not deliver the rest). */
export declare function closeOrder(ctx: PurchaseCtx, id: string, body: PurchaseOrderCloseBody): Promise<void>;
/** D5: reopen a closed order. */
export declare function reopenOrder(ctx: PurchaseCtx, id: string, body: PurchaseOrderCloseBody): Promise<void>;
