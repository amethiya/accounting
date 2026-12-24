import { issue, PURCHASE_ORDER_SPEC } from './purchase.orders.service.js';
import { registerPurchaseReviewType, type PurchaseReviewOps } from './purchase.review-adapter.js';

/**
 * T-1404 D3: registers the purchase order with the review engine through the T-1403 factory.
 * Numbered on submit (Q-REV-03 A: the order is handed to the supplier); approval IS the issue
 * (`-> approved`, no voucher: `toVoucher` is null because the spec has no voucher direction).
 * Importing this module registers the adapter (the routes, the seed and the review composition all
 * import it).
 *
 * The snapshot drops the bill-only fields (supplier bill number, date and total, due date, purchase
 * ledger) and adds the expected delivery date.
 */
const NOT_ON_AN_ORDER = ['supplierBillNumber', 'supplierBillDate', 'dueDate', 'purchaseLedger', 'supplierBillTotal'];

const orderExtension: NonNullable<PurchaseReviewOps['snapshotExtension']> = async (_ctx, header) => ({
  omitFields: NOT_ON_AN_ORDER,
  fields: [{ key: 'expectedDate', labelKey: 'review.purchase_order.field.expectedDate', kind: 'date', value: header.expectedDate, display: null }],
});

export const purchaseOrderAdapter = registerPurchaseReviewType('purchase_order', PURCHASE_ORDER_SPEC, {
  numbering: 'on_submit',
  post: (ctx, id, body) => issue(ctx, id, body),
  snapshotExtension: orderExtension,
});
