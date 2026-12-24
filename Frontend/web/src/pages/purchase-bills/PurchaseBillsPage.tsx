import { PurchaseDocumentList } from '../../widgets/purchase-document-list/index.js';

/** `/purchase/bills` (T-1411 D1): the bill list inside the Purchase frame. */
export function PurchaseBillsPage() {
  return <PurchaseDocumentList type="purchase_bill" />;
}
