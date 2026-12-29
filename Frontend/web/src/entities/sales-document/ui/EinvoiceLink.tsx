import { FOREIGN_STATE_CODE } from '@books/shared';
import type { SalesDocumentDetail } from '@books/shared';
import { QrCode } from 'lucide-react';
import { Link } from 'react-router-dom';

import { useSalesTranslation } from '../../../shared/i18n/index.js';
import { Button, Can } from '../../../shared/ui/index.js';

/** Opens the e-invoice of a posted invoice or credit note to a registered or foreign buyer. */
export function EinvoiceLink({ doc }: { doc: Pick<SalesDocumentDetail, 'id' | 'docType' | 'status' | 'customerSnapshot' | 'placeOfSupply'> }) {
  const { t } = useSalesTranslation();
  const reported = (doc.docType === 'sales_invoice' || doc.docType === 'credit_note') && doc.status === 'posted';
  if (!reported || (!doc.customerSnapshot.gstin && doc.placeOfSupply !== FOREIGN_STATE_CODE)) return null;
  return (
    <Can permission="einvoice.view">
      <Button asChild variant="outline">
        <Link to={`/gst/einvoices?document=${doc.id}`}>
          <QrCode aria-hidden="true" className="h-4 w-4" />
          {t('sales:actions.einvoice')}
        </Link>
      </Button>
    </Can>
  );
}
