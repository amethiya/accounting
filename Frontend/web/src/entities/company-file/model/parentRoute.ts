import type { FileView } from '@books/shared';

/** Where the thing a file belongs to opens in the app; null when it has no page. */
export function fileParentRoute(parent: NonNullable<FileView['parent']>): string | null {
  switch (parent.type) {
    case 'purchase_bill':
      return `/purchase/bills/${parent.id}`;
    case 'purchase_order':
      return `/purchase/orders/${parent.id}`;
    case 'debit_note':
      return `/purchase/debit-notes/${parent.id}`;
    case 'expense':
      return `/expenses/${parent.id}`;
    case 'expense_receipt':
      return `/expenses/receipts?focus=${parent.id}`;
    case 'statement_upload':
      return '/statement/uploads';
    case 'gst_2b_upload':
      return '/gst/gstr2b';
    case 'client_request':
      return `/requests/${parent.id}`;
    default:
      return null;
  }
}
