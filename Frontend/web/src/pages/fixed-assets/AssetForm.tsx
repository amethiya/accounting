import { assetBody } from '@books/shared';
import type { AssetBody, AssetCategoryView, AssetDetail } from '@books/shared';

import { residualOf } from './residual.js';
import { PartySelect } from '../../entities/party/index.js';
import type { PartyOption } from '../../entities/party/index.js';
import { useAssetsTranslation } from '../../shared/i18n/index.js';
import { todayIso } from '../../shared/lib/dates.js';
import { RecordForm } from '../../shared/ui/index.js';

export interface AssetFormProps {
  categories: AssetCategoryView[];
  asset?: AssetDetail | undefined;
  onSubmit: (body: AssetBody) => Promise<unknown>;
  onCancel: () => void;
}

/** Add or edit an asset. Picking a category fills in its life, method and end value; each can be changed for one asset. */
export function AssetForm({ categories, asset, onSubmit, onCancel }: AssetFormProps) {
  const { t } = useAssetsTranslation();
  const locked = asset?.locked === true;
  const initial = {
    name: asset?.name ?? '',
    categoryId: asset?.category.id ?? '',
    purchaseDate: asset?.purchaseDate ?? todayIso(),
    putToUseDate: asset?.putToUseDate ?? todayIso(),
    cost: asset?.cost ?? '',
    residualValue: asset?.residualValue ?? '',
    method: asset?.method ?? ('slm' as string),
    lifeYears: asset?.lifeYears ?? '',
    wdvRate: asset?.wdvRate ?? '',
    openingAccumulated: asset?.openingAccumulated ?? '',
    openingAsOf: asset?.openingAsOf ?? '',
    supplierId: (asset?.supplier ?? null) as PartyOption | null,
    location: asset?.location ?? '',
    serialNumber: asset?.serialNumber ?? '',
    notes: asset?.notes ?? '',
  };
  return (
    <RecordForm
      schema={assetBody}
      initial={initial}
      onSubmit={onSubmit}
      onCancel={onCancel}
      derive={(patch, values) => {
        const next = { ...values, ...patch };
        const category = categories.find((c) => c.id === next.categoryId);
        if (!category || locked) return patch;
        const filled = patch.categoryId !== undefined ? { ...patch, method: category.method as string, lifeYears: category.lifeYears, wdvRate: category.wdvRate ?? '' } : patch;
        return patch.categoryId !== undefined || patch.cost !== undefined ? { ...filled, residualValue: residualOf(next.cost, category.residualPercent) } : filled;
      }}
      fields={[
        { name: 'name', label: t('assets:field.name'), kind: 'text', required: true, maxLength: 160, wide: true },
        { name: 'categoryId', label: t('assets:field.category'), kind: 'select', required: true, disabled: locked, options: categories.map((c) => ({ value: c.id, label: c.name })) },
        { name: 'cost', label: t('assets:field.cost'), kind: 'money', required: true, disabled: locked, hint: t('assets:hint.cost') },
        { name: 'purchaseDate', label: t('assets:field.purchaseDate'), kind: 'date', required: true, disabled: locked },
        { name: 'putToUseDate', label: t('assets:field.putToUseDate'), kind: 'date', required: true, disabled: locked },
        { name: 'method', label: t('assets:field.method'), kind: 'select', required: true, disabled: locked, options: [{ value: 'slm', label: t('assets:method.slm') }, { value: 'wdv', label: t('assets:method.wdv') }] },
        { name: 'lifeYears', label: t('assets:field.lifeYears'), kind: 'text', required: true, disabled: locked, maxLength: 6 },
        { name: 'residualValue', label: t('assets:field.residualValue'), kind: 'money', disabled: locked },
        { name: 'wdvRate', label: t('assets:field.wdvRate'), kind: 'rate', disabled: locked, hint: t('assets:hint.wdvRate'), show: (v) => v.method === 'wdv' },
        { name: 'openingAccumulated', label: t('assets:field.openingAccumulated'), kind: 'money', disabled: locked, hint: t('assets:hint.opening') },
        { name: 'openingAsOf', label: t('assets:field.openingAsOf'), kind: 'date', disabled: locked },
        { name: 'supplierId', label: t('assets:field.supplier'), kind: 'custom', render: (value, onChange) => <PartySelect type="supplier" value={value as PartyOption | null} onChange={onChange} /> },
        { name: 'location', label: t('assets:field.location'), kind: 'text', maxLength: 120 },
        { name: 'serialNumber', label: t('assets:field.serialNumber'), kind: 'text', maxLength: 80 },
        { name: 'notes', label: t('assets:field.notes'), kind: 'textarea' },
      ]}
    />
  );
}
