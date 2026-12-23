/**
 * Where a reviewed document opens in the app: its own page. Only document types that have a page
 * are listed; a type without one returns null, so the row is shown but not made a link. Later
 * modules add their route here when they flip `available` in the review registry.
 */
export function reviewDocumentRoute(documentType: string, documentId: string): string | null {
  switch (documentType) {
    case 'manual_voucher':
      return `/accounting/vouchers/${documentId}`;
    case 'stock_transfer':
      return `/inventory/transfers/${documentId}`;
    case 'stock_adjustment':
      return `/inventory/adjustments/${documentId}`;
    case 'sales_invoice':
      return `/sales/invoices/${documentId}`;
    case 'quotation':
      return `/sales/quotations/${documentId}`;
    case 'proforma_invoice':
      return `/sales/proformas/${documentId}`;
    case 'sales_order':
      return `/sales/orders/${documentId}`;
    case 'delivery_challan':
      return `/sales/challans/${documentId}`;
    case 'credit_note':
      return `/sales/credit-notes/${documentId}`;
    case 'purchase_bill':
      return `/purchase/bills/${documentId}`;
    case 'purchase_order':
      return `/purchase/orders/${documentId}`;
    case 'debit_note':
      return `/purchase/debit-notes/${documentId}`;
    case 'expense':
      return `/expenses/${documentId}`;
    case 'receipt':
      return `/banking/receipts/${documentId}`;
    case 'payment':
      return `/banking/payments/${documentId}`;
    case 'contra':
      return `/banking/contras/${documentId}`;
    default:
      return null;
  }
}
