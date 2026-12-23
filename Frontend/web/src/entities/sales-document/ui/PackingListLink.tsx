import { hasPackingList } from '@books/shared';
import type { SalesDocumentDetail } from '@books/shared';
import { Package } from 'lucide-react';
import { Link } from 'react-router-dom';

import { useSalesTranslation } from '../../../shared/i18n/index.js';
import { Button } from '../../../shared/ui/index.js';
import { packingListPath } from '../model/paths.js';

/** Opens the packing list of an issued proforma or challan, or a posted invoice, when it has goods to pack. */
export function PackingListLink({ doc }: { doc: Pick<SalesDocumentDetail, 'id' | 'docType' | 'status' | 'lines'> }) {
  const { t } = useSalesTranslation();
  const packable = hasPackingList(doc.docType) && (doc.status === 'issued' || doc.status === 'posted') && doc.lines.some((l) => l.item.itemType === 'goods' && l.quantity);
  if (!packable) return null;
  return (
    <Button asChild variant="outline">
      <Link to={packingListPath(doc.id)}>
        <Package aria-hidden="true" className="h-4 w-4" />
        {t('sales:packing.open')}
      </Link>
    </Button>
  );
}
