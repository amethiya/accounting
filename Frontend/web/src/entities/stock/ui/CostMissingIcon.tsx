import { Info } from 'lucide-react';

import { useInventoryTranslation } from '../../../shared/i18n/index.js';

/** An info icon with its explanation as a tooltip and as screen-reader text: the stock has no cost yet, so its value is not complete. */
export function CostMissingIcon() {
  const { t } = useInventoryTranslation();
  const text = t('inventory:stock.costMissing');
  return (
    <span className="inline-flex text-info" title={text} data-testid="cost-missing">
      <Info aria-hidden="true" className="h-4 w-4" />
      <span className="sr-only">{text}</span>
    </span>
  );
}
