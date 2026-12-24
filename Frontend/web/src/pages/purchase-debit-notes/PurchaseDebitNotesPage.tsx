import { PurchaseDocumentList } from '../../widgets/purchase-document-list/index.js';

/** `/purchase/debit-notes` (T-1414 D1): the debit note list inside the Purchase frame. No "New": a debit note starts from a posted bill. */
export function PurchaseDebitNotesPage() {
  return <PurchaseDocumentList type="debit_note" />;
}
