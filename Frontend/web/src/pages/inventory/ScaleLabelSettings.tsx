import { barcodeSettingsBody, readScaleLabel, ean13CheckDigit } from '@books/shared';
import type { ScaleValueKind } from '@books/shared';

import { getBarcodeSettings, saveBarcodeSettings } from '../../shared/api/barcodes.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useInventoryTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Form, SectionCard, Skeleton, toast } from '../../shared/ui/index.js';

interface ScaleValues {
  scaleEnabled: boolean;
  scalePrefix: string;
  itemDigits: string;
  valueDigits: string;
  valueKind: ScaleValueKind;
  valueDecimals: string;
}
const whole = (v: string): number => (/^\d+$/.test(v.trim()) ? Number(v) : NaN);
const KINDS: ScaleValueKind[] = ['weight', 'price'];

/** One label taken apart in colours, so the numbers can be compared with a label from the scale. */
function Example({ values }: { values: ScaleValues }) {
  const { t } = useInventoryTranslation();
  const item = whole(values.itemDigits);
  const value = whole(values.valueDigits);
  if (!values.scaleEnabled || values.scalePrefix.length + item + value !== 12) return null;
  const itemPart = '25'.padStart(item, '0');
  const valuePart = '1250'.padStart(value, '0');
  const first = values.scalePrefix + itemPart + valuePart;
  const read = readScaleLabel(first + ean13CheckDigit(first), { scaleEnabled: true, scalePrefix: values.scalePrefix, itemDigits: item, valueDigits: value, valueDecimals: whole(values.valueDecimals) || 0 });
  const parts = [
    { key: 'prefix', text: values.scalePrefix, tone: 'bg-surface-muted text-text' },
    { key: 'item', text: itemPart, tone: 'bg-primary-subtle text-primary' },
    { key: values.valueKind, text: valuePart, tone: 'bg-success-subtle text-success' },
    { key: 'check', text: ean13CheckDigit(first), tone: 'bg-surface-muted text-text-muted' },
  ] as const;
  return (
    <div className="flex flex-col gap-2 rounded-md border border-border p-3">
      <p className="text-sm font-medium">{t('inventory:scale.example')}</p>
      <div className="flex flex-wrap gap-2">
        {parts.map((p) => (
          <span key={p.key} className={`flex flex-col items-center rounded-md px-3 py-2 ${p.tone}`}>
            <span className="font-mono text-lg">{p.text}</span>
            <span className="text-xs">{t(`inventory:scale.part.${p.key}`)}</span>
          </span>
        ))}
      </div>
      {read ? <p className="text-sm text-text-muted">{t(`inventory:scale.means.${values.valueKind}`, { item: read.itemNumber.replace(/^0+/, ''), value: read.value })}</p> : null}
    </div>
  );
}

/** How the shop's weighing scale writes its labels (T-6604). */
export function ScaleLabelSettings() {
  const { t } = useInventoryTranslation();
  const canEdit = usePermission('inventory.edit');
  const query = useModuleQuery(['inventory', 'barcode-settings'], getBarcodeSettings);
  const save = useModuleMutation(saveBarcodeSettings);
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('inventory:scale.title')} />;
  const s = query.data;
  if (!s) return <Skeleton className="h-64 w-full" />;
  return (
    <SectionCard title={t('inventory:scale.title')} description={t('inventory:scale.body')}>
      <Form<ScaleValues>
        key={s.version}
        readOnly={!canEdit}
        schema={barcodeSettingsBody}
        initialValues={{ scaleEnabled: s.scaleEnabled, scalePrefix: s.scalePrefix, itemDigits: String(s.itemDigits), valueDigits: String(s.valueDigits), valueKind: s.valueKind, valueDecimals: String(s.valueDecimals) }}
        toBody={(v) => ({ ...v, itemDigits: whole(v.itemDigits), valueDigits: whole(v.valueDigits), valueDecimals: whole(v.valueDecimals), version: s.version })}
        onSubmit={async (body) => {
          await save.mutateAsync(barcodeSettingsBody.parse(body));
          toast({ tone: 'success', title: t('common:record.saved') });
        }}
        fields={[
          { name: 'scaleEnabled', type: 'switch', label: t('inventory:scale.on'), wide: true },
          { name: 'scalePrefix', type: 'text', label: t('inventory:scale.prefix'), hint: t('inventory:scale.prefixHint'), inputMode: 'numeric', show: (v) => v.scaleEnabled },
          { name: 'itemDigits', type: 'number', label: t('inventory:scale.itemDigits'), hint: t('inventory:scale.itemDigitsHint'), show: (v) => v.scaleEnabled },
          { name: 'valueKind', type: 'segmented', label: t('inventory:scale.valueKind'), options: KINDS.map((value) => ({ value, label: t(`inventory:scale.part.${value}`) })), show: (v) => v.scaleEnabled },
          { name: 'valueDigits', type: 'number', label: t('inventory:scale.valueDigits'), show: (v) => v.scaleEnabled },
          { name: 'valueDecimals', type: 'number', label: t('inventory:scale.valueDecimals'), hint: t('inventory:scale.valueDecimalsHint'), show: (v) => v.scaleEnabled },
        ]}
      >
        {({ values }) => <Example values={values} />}
      </Form>
    </SectionCard>
  );
}
