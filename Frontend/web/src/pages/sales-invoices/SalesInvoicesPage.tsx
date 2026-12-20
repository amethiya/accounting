import { SalesDocumentList } from '../../widgets/sales-document-list/index.js';

/** `/sales/invoices` (T-1311 D1): the invoice list inside the Sales frame. */
export function SalesInvoicesPage() {
  return <SalesDocumentList type="sales_invoice" />;
}
