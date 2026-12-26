import { ITEM_TRACKING } from '@books/shared';
import type { ItemResponse } from '@books/shared';

import { UnitField } from './UnitField.js';
import { useFeatureOn } from '../../../entities/company-settings/index.js';
import { useUqcCodes } from '../../../entities/gst/index.js';
import { itemTypeOptions } from '../../../entities/item/index.js';
import { itemGroupOptions, useItemGroups } from '../../../entities/item-group/index.js';
import { taxRateOptionsWithCurrent, useAllTaxRates } from '../../../entities/tax-rate/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useSaveRecord } from '../../../shared/hooks/useSaveRecord.js';
import { useMastersTranslation } from '../../../shared/i18n/index.js';
import { Form, asTyped } from '../../../shared/ui/index.js';
import type { ItemFormValues } from '../model/schema.js';
import { blankItemFormValues, buildItemFormSchema, itemCreatePayload, itemToFormValues, itemUpdatePayload } from '../model/schema.js';
import { useItemSave, useItemWriteRoute } from '../model/useItemSave.js';

export interface ItemFormProps {
  mode: 'create' | 'edit';
  item?: ItemResponse;
  onSaved: (item: ItemResponse) => void;
  onCancel: () => void;
}

/** Create/edit form for an Item (T-0311 WP-E2). Switching Goods -> Service clears and hides `hsnCode` (the service rejects it for a service item); switching back requires it again. */
export function ItemForm({ mode, item, onSaved, onCancel }: ItemFormProps) {
  const { t } = useMastersTranslation();
  const { taxRates } = useAllTaxRates();
  const route = useItemWriteRoute(mode, item);
  const { create, update } = useItemSave(route);
  const { visible, viaInventory } = route;
  const keepsBatches = useFeatureOn('stock_batches');
  const barcodesOn = useFeatureOn('barcodes');
  const unitsOn = useFeatureOn('second_units') || Boolean(item?.altUnit);
  const offersOn = useFeatureOn('free_quantity') || Boolean(item?.schemeBuyQuantity);
  const groups = useItemGroups();
  const uqcCodes = useUqcCodes();
  // The unit hint mentions UQC suggestions only when the list is actually there (gst.view held and loaded).
  const canSuggestUnits = usePermission('gst.view') && uqcCodes.data !== undefined;
  const save = useSaveRecord<ItemFormValues, ItemResponse>({
    record: item,
    create: (values) => create.mutateAsync(itemCreatePayload(values, visible)),
    patchOf: (values) => itemUpdatePayload(values, visible),
    update: (id, patch) => update.mutateAsync({ id, patch }),
    nameOf: (saved) => saved.name,
    onSaved,
    onCancel,
  });

  return (
    <Form
      id="item-form"
      actions="bar"
      initialValues={item ? itemToFormValues(item) : blankItemFormValues()}
      schema={buildItemFormSchema(mode)}
      toBody={asTyped}
      onSubmit={save}
      onCancel={onCancel}
      derive={(patch, values) => (patch.itemType && patch.itemType !== values.itemType ? { ...patch, hsnCode: '' } : patch)}
      sections={[
        {
          title: t('masters:item.form.section.basic'),
          fields: [
            { name: 'name', type: 'text', label: t('masters:item.field.name.label'), required: true },
            { name: 'code', type: 'text', label: t('masters:item.field.code.label') },
            // Through the stock-keeping door only goods exist (T-1207 D7), so there is nothing to choose.
            { name: 'itemType', type: 'segmented', label: t('masters:item.field.itemType.label'), required: true, options: itemTypeOptions(t), show: () => !viaInventory },
            {
              name: 'unit',
              type: 'custom',
              label: t('masters:item.field.unit.label'),
              required: true,
              hint: canSuggestUnits ? t('masters:item.field.unit.hintGst') : t('masters:item.field.unit.hint'),
              render: ({ value, onChange }) => <UnitField value={value as string} onChange={onChange} />,
            },
          ],
        },
        {
          title: t('masters:item.form.section.tax'),
          fields: [
            { name: 'hsnCode', type: 'text', label: t('masters:item.field.hsnCode.label'), required: true, inputMode: 'numeric', show: (v) => viaInventory || v.itemType === 'goods' },
            { name: 'hsnCode', type: 'text', label: t('masters:item.field.hsnCode.sacLabel'), hint: t('masters:item.field.hsnCode.sacHint'), inputMode: 'numeric', show: (v) => !viaInventory && v.itemType === 'service' },
            {
              name: 'taxRateId',
              type: 'select',
              label: t('masters:item.field.taxRateId.label'),
              options: [{ value: '', label: t('masters:item.field.taxRateId.none') }, ...taxRateOptionsWithCurrent(taxRates, item?.taxRateId ?? null, t)],
            },
          ],
        },
        {
          title: t('masters:item.form.section.pricing'),
          show: () => visible.sale || visible.cost,
          fields: [
            { name: 'saleRate', type: 'rate', label: t('masters:item.field.saleRate.label'), show: () => visible.sale },
            { name: 'purchaseRate', type: 'rate', label: t('masters:item.field.purchaseRate.label'), show: () => visible.cost },
          ],
        },
        {
          title: t('masters:item.form.section.stock'),
          fields: [
            { name: 'openingStock', type: 'quantity', label: t('masters:item.field.openingStock.label') },
            { name: 'openingStockRate', type: 'rate', label: t('masters:item.field.openingStockRate.label'), show: () => visible.cost },
            { name: 'reorderLevel', type: 'quantity', label: t('masters:item.field.reorderLevel.label') },
            { name: 'maxStock', type: 'quantity', label: t('masters:item.field.maxStock.label'), hint: t('masters:item.field.maxStock.hint') },
            {
              name: 'tracking',
              type: 'select',
              label: t('masters:item.field.tracking.label'),
              hint: t('masters:item.field.tracking.hint'),
              show: (v) => keepsBatches && v.itemType === 'goods',
              options: ITEM_TRACKING.map((value) => ({ value, label: t(`masters:item.field.tracking.${value}`) })),
            },
            {
              name: 'tracksExpiry',
              type: 'checkbox',
              label: t('masters:item.field.tracksExpiry.label'),
              hint: t('masters:item.field.tracksExpiry.hint'),
              show: (v) => keepsBatches && v.itemType === 'goods' && v.tracking !== 'none',
            },
          ],
        },
        {
          title: t('masters:item.form.section.grouping'),
          fields: [
            { name: 'alias', type: 'text', label: t('masters:item.field.alias.label'), hint: t('masters:item.field.alias.hint'), autoComplete: 'off', validation: { maxLength: 40 } },
            {
              name: 'groupId',
              type: 'select',
              label: t('masters:item.field.groupId.label'),
              hint: t('masters:item.field.groupId.hint'),
              options: [{ value: '', label: t('masters:item.field.groupId.none') }, ...itemGroupOptions(groups, 'group', item?.groupId)],
            },
            {
              name: 'categoryId',
              type: 'select',
              label: t('masters:item.field.categoryId.label'),
              options: [{ value: '', label: t('masters:item.field.categoryId.none') }, ...itemGroupOptions(groups, 'category', item?.categoryId)],
            },
            { name: 'barcode', type: 'text', label: t('masters:item.field.barcode.label'), hint: t('masters:item.field.barcode.hint'), autoComplete: 'off', show: () => barcodesOn || Boolean(item?.barcode), validation: { maxLength: 48 } },
            { name: 'description', type: 'textarea', label: t('masters:item.field.description.label'), hint: t('masters:item.field.description.hint'), wide: true, validation: { maxLength: 500 } },
          ],
        },
        {
          title: t('masters:item.form.section.unitsAndOffer'),
          show: () => unitsOn || offersOn,
          fields: [
            {
              name: 'altUnit',
              type: 'custom',
              label: t('masters:item.field.altUnit.label'),
              hint: t('masters:item.field.altUnit.hint'),
              show: () => unitsOn,
              render: ({ value, onChange }) => <UnitField value={value as string} onChange={onChange} />,
            },
            { name: 'altUnitFactor', type: 'quantity', label: t('masters:item.field.altUnitFactor.label'), hint: t('masters:item.field.altUnitFactor.hint'), show: () => unitsOn },
            { name: 'altBarcode', type: 'text', label: t('masters:item.field.altBarcode.label'), hint: t('masters:item.field.altBarcode.hint'), autoComplete: 'off', show: (v) => unitsOn && barcodesOn && v.altUnit !== '', validation: { maxLength: 48 } },
            { name: 'schemeBuyQuantity', type: 'quantity', label: t('masters:item.field.schemeBuyQuantity.label'), hint: t('masters:item.field.schemeBuyQuantity.hint'), show: () => offersOn },
            { name: 'schemeFreeQuantity', type: 'quantity', label: t('masters:item.field.schemeFreeQuantity.label'), show: () => offersOn },
          ],
        },
      ]}
    />
  );
}
