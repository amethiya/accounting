import type { SalesDocumentDetail } from '@books/shared';
import { Truck } from 'lucide-react';
import { Link } from 'react-router-dom';

import { useSalesTranslation } from '../../../shared/i18n/index.js';
import { Button, Can } from '../../../shared/ui/index.js';

/** Opens the e-way bill details of a posted invoice or an issued challan that moves goods. */
export function EwayBillLink({ doc }: { doc: Pick<SalesDocumentDetail, 'id' | 'docType' | 'status' | 'lines'> }) {
  const { t } = useSalesTranslation();
  const moves = (doc.docType === 'sales_invoice' && doc.status === 'posted') || (doc.docType === 'delivery_challan' && doc.status === 'issued');
  if (!moves || !doc.lines.some((l) => l.item.itemType === 'goods')) return null;
  return (
    <Can permission="ewaybill.view">
      <Button asChild variant="outline">
        <Link to={`/gst/eway-bills?document=${doc.id}`}>
          <Truck aria-hidden="true" className="h-4 w-4" />
          {t('sales:actions.ewayBill')}
        </Link>
      </Button>
    </Can>
  );
}
