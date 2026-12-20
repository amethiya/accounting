import { PurchaseDocumentList } from '../../widgets/purchase-document-list/index.js';

/** `/purchase/orders` (T-1413 D1, D2): the purchase order list inside the Purchase frame. */
export function PurchaseOrdersPage() {
  return <PurchaseDocumentList type="purchase_order" />;
}
