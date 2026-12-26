import { fetchPurchasePdf, type PurchasePdfType } from '../../../shared/api/purchase.js';
import { PrintPdfMenu } from '../../print-pdf/index.js';

export interface PrintPurchaseDocumentProps {
  type: PurchasePdfType;
  doc: { id: string; number: string | null; status: string };
  /** `button` on a document page, `icon` in a list row menu. */
  variant?: 'button' | 'icon';
}

/** "Print" on a purchase order, a debit note or a purchase bill (`purchase.print`). */
export function PrintPurchaseDocument({ type, doc, variant = 'button' }: PrintPurchaseDocumentProps) {
  return <PrintPdfMenu permission="purchase.print" doc={doc} variant={variant} load={(options) => fetchPurchasePdf(type, doc.id, options)} />;
}
