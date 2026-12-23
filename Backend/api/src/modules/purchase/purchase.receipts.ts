import type { PurchaseCtx } from './purchase.types.js';

/**
 * Where a feature that receives goods apart from the bill joins the purchase edges. Without one, a bill is the goods
 * receipt (Q-PUR-15 A) and nothing here does anything.
 */
export interface GoodsReceiptHook {
  /** An order was issued. */
  orderIssued(ctx: PurchaseCtx, orderId: string): Promise<void>;
  /** Refuses when the order may not be voided. */
  orderVoiding(ctx: PurchaseCtx, orderId: string): Promise<void>;
  /** A bill is about to post. Returns the orders whose goods entered stock already, or will, with their own receipt. */
  billPosting(ctx: PurchaseCtx, billId: string, orderIds: string[]): Promise<ReadonlySet<string>>;
}

let hook: GoodsReceiptHook = {
  orderIssued: async () => undefined,
  orderVoiding: async () => undefined,
  billPosting: async () => new Set(),
};
export function registerGoodsReceiptHook(next: GoodsReceiptHook): void {
  hook = next;
}
export const goodsReceipts = (): GoodsReceiptHook => hook;
