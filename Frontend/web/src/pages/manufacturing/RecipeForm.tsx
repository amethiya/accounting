import { recipeBody } from '@books/shared';
import type { RecipeBody, RecipeDetail } from '@books/shared';

import { ItemPicker } from '../../entities/item/index.js';
import type { ItemOption } from '../../entities/item/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useManufacturingTranslation } from '../../shared/i18n/index.js';
import { blankToNull } from '../../shared/lib/blank-to-null.js';
import { LineEditor, QuantityField, PlainNumberField, Form } from '../../shared/ui/index.js';

interface Row {
  itemId: ItemOption | null;
  quantity: string;
  wastePercent: string;
}
const newRow = (): Row => ({ itemId: null, quantity: '1', wastePercent: '' });
const option = (item: { id: string; name: string }, unit: string): ItemOption => ({ ...item, code: null, unit });

export function RecipeForm({ recipe: r, onSubmit, onCancel }: { recipe?: RecipeDetail | undefined; onSubmit: (body: RecipeBody) => Promise<unknown>; onCancel: () => void }) {
  const { t } = useManufacturingTranslation();
  const seesCost = usePermission('accounting.view');
  return (
    <Form
      schema={recipeBody}
      initialValues={{
        itemId: r ? option(r.item, r.unit) : (null as ItemOption | null),
        makes: r?.makes ?? '1',
        extraCost: r?.extraCost ?? '',
        active: r?.active ?? true,
        notes: r?.notes ?? '',
        lines: r ? r.lines.map((l): Row => ({ itemId: option(l.item, l.unit), quantity: l.quantity, wastePercent: Number(l.wastePercent) ? l.wastePercent : '' })) : [newRow()],
      }}
      toBody={({ lines, itemId, extraCost, ...v }) => ({
        ...blankToNull(v),
        ...(seesCost ? { extraCost: extraCost || null } : {}),
        itemId: itemId?.id ?? null,
        lines: lines.map((l) => ({ itemId: l.itemId?.id ?? null, quantity: l.quantity || null, wastePercent: l.wastePercent || null })),
      })}
      onSubmit={onSubmit}
      onCancel={onCancel}
      fields={[
        { name: 'itemId', label: t('manufacturing:field.item'), type: 'custom', required: true, render: ({ value, onChange }) => <ItemPicker itemType="goods" disabled={r !== undefined} value={value as ItemOption | null} onChange={onChange} /> },
        { name: 'makes', label: t('manufacturing:field.makes'), type: 'quantity', required: true },
        { name: 'extraCost', label: t('manufacturing:field.extraCost'), type: 'money', hint: t('manufacturing:recipe.extraHint'), show: () => seesCost },
        { name: 'active', label: t('manufacturing:field.active'), type: 'checkbox', show: () => r !== undefined },
        { name: 'notes', label: t('manufacturing:field.notes'), type: 'textarea', validation: { maxLength: 1000 } },
      ]}
    >
      {({ values, set, errorOf }) => (
        <LineEditor<Row>
          title={t('manufacturing:field.materials')}
          path="lines"
          errorOf={errorOf}
          rows={values.lines}
          onChange={(lines) => set({ lines })}
          newRow={newRow}
          columns={[
            {
              key: 'itemId',
              label: t('common:record.item'),
              render: (l, change, label, error) => <ItemPicker itemType="goods" aria-label={label} aria-invalid={error !== undefined} value={l.itemId} onChange={(item) => change({ itemId: item })} />,
            },
            { key: 'quantity', label: t('common:record.quantity'), width: 'md:w-28', render: (l, change, label) => <QuantityField aria-label={label} value={l.quantity} onChange={(quantity) => change({ quantity })} /> },
            { key: 'wastePercent', label: t('manufacturing:field.waste'), width: 'md:w-28', render: (l, change, label) => <PlainNumberField aria-label={label} value={l.wastePercent} onChange={(wastePercent) => change({ wastePercent })} /> },
          ]}
        />
      )}
    </Form>
  );
}
