import type { ItemResponse } from '@books/shared';

import { enumLabel } from '../../../shared/i18n/index.js';
import type { MastersT } from '../../../shared/i18n/index.js';
import { formatQuantity, formatRate } from '../../../shared/lib/money.js';
import type { DescriptionItem } from '../../../shared/ui/index.js';

export function itemDescriptionItems(
  item: ItemResponse,
  resolveTaxRateLabel: (id: string | null) => string,
  t: MastersT,
): DescriptionItem[] {
  return [
    { label: t('masters:item.field.code.label'), value: item.code ?? '—' },
    ...(item.alias ? [{ label: t('masters:item.field.alias.label'), value: item.alias }] : []),
    ...(item.barcode ? [{ label: t('masters:item.field.barcode.label'), value: item.barcode }] : []),
    ...(item.groupName ? [{ label: t('masters:item.field.groupId.label'), value: item.groupName }] : []),
    ...(item.categoryName ? [{ label: t('masters:item.field.categoryId.label'), value: item.categoryName }] : []),
    { label: t('masters:item.field.itemType.label'), value: enumLabel(t, 'itemType', item.itemType) },
    { label: t('masters:item.field.unit.label'), value: item.unit },
    { label: t('masters:item.field.hsnCode.label'), value: item.hsnCode ?? '—' },
    { label: t('masters:item.field.taxRateId.label'), value: resolveTaxRateLabel(item.taxRateId) },
    { label: t('masters:item.field.saleRate.label'), value: item.saleRate === null ? '—' : formatRate(item.saleRate) },
    { label: t('masters:item.field.purchaseRate.label'), value: item.purchaseRate === null ? '—' : formatRate(item.purchaseRate) },
    { label: t('masters:item.field.openingStock.label'), value: formatQuantity(item.openingStock) },
    { label: t('masters:item.field.openingStockRate.label'), value: item.openingStockRate === null ? '—' : formatRate(item.openingStockRate) },
    { label: t('masters:item.field.reorderLevel.label'), value: formatQuantity(item.reorderLevel) },
    ...(/[1-9]/.test(item.maxStock) ? [{ label: t('masters:item.field.maxStock.label'), value: formatQuantity(item.maxStock) }] : []),
    ...(item.altUnit && item.altUnitFactor
      ? [{ label: t('masters:item.field.altUnit.label'), value: t('common:lineUnits.holds', { unit: item.altUnit, holds: formatQuantity(item.altUnitFactor), own: item.unit }) }]
      : []),
    ...(item.schemeBuyQuantity && item.schemeFreeQuantity
      ? [{ label: t('masters:item.form.section.unitsAndOffer'), value: t('common:lineUnits.offer', { buy: formatQuantity(item.schemeBuyQuantity), free: formatQuantity(item.schemeFreeQuantity) }) }]
      : []),
    ...(item.description ? [{ label: t('masters:item.field.description.label'), value: item.description }] : []),
    ...(item.tracking === 'none'
      ? []
      : [
          { label: t('masters:item.field.tracking.label'), value: t(`masters:item.field.tracking.${item.tracking}`) },
          { label: t('masters:item.field.tracksExpiry.label'), value: t(item.tracksExpiry ? 'common:yes' : 'common:no') },
        ]),
  ];
}
