import { CreditNoteList } from '../../widgets/sales-document-list/index.js';

/** `/sales/credit-notes` (T-1313 D1): the credit note list inside the Sales frame. No "New" button: a credit note starts from an invoice. */
export function SalesCreditNotesPage() {
  return <CreditNoteList />;
}
