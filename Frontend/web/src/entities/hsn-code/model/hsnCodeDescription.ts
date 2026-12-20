import type { HsnCodeResponse } from '@books/shared';

import { enumLabel } from '../../../shared/i18n/index.js';
import type { MastersT } from '../../../shared/i18n/index.js';
import type { DescriptionItem } from '../../../shared/ui/index.js';

export function hsnCodeDescriptionItems(
  hsnCode: HsnCodeResponse,
  resolveTaxRateLabel: (id: string | null) => string,
  t: MastersT,
): DescriptionItem[] {
  return [
    { label: t('masters:hsnCode.field.kind.label'), value: enumLabel(t, 'hsnKind', hsnCode.kind) },
    { label: t('masters:hsnCode.field.description.label'), value: hsnCode.description },
    { label: t('masters:hsnCode.field.defaultTaxRateId.label'), value: resolveTaxRateLabel(hsnCode.defaultTaxRateId) },
  ];
}
