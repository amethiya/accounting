import type { TaxRateResponse } from '@books/shared';

import type { MastersT } from '../../../shared/i18n/index.js';
import { formatPercent } from '../../../shared/lib/money.js';
import type { DescriptionItem } from '../../../shared/ui/index.js';

export function taxRateDescriptionItems(taxRate: TaxRateResponse, t: MastersT): DescriptionItem[] {
  return [
    { label: t('masters:taxRate.field.rate.label'), value: formatPercent(taxRate.rate) },
    { label: t('masters:taxRate.field.cessRate.label'), value: formatPercent(taxRate.cessRate) },
  ];
}
