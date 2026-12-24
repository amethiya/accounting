import { finishBody, materialMoveBody } from '@books/shared';
import type { FinishBody, LotPick, MaterialMoveBody, WorkOrderDetail } from '@books/shared';

import { ItemPicker } from '../../entities/item/index.js';
import type { ItemOption } from '../../entities/item/index.js';
import { LotPicker } from '../../features/pick-lots/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useManufacturingTranslation } from '../../shared/i18n/index.js';
import { blankToNull } from '../../shared/lib/blank-to-null.js';
import { todayIso } from '../../shared/lib/dates.js';
import { lotsBody } from '../../shared/lib/lots.js';
import { LineEditor, QuantityField, Form } from '../../shared/ui/index.js';

interface Row {
  itemId: ItemOption | null;
  quantity: string;
}
/** Difference of two plain quantities, never below zero, without trailing zeros. */
const left = (a: string, b: string): string => String(Number(Math.max(Number(a) - Number(b), 0).toFixed(4)));

/** Takes materials for the order, or puts unused ones back. Starts from what is still needed, or from what was used. */
export function MaterialForm({ order, kind, onSubmit, onCancel }: { order: WorkOrderDetail; kind: 'issue' | 'return'; onSubmit: (body: MaterialMoveBody) => Promise<unknown>; onCancel: () => void }) {
  const { t } = useManufacturingTranslation();
  const rows = order.materials.map((m): Row => ({ itemId: { ...m.item, code: null, unit: m.unit }, quantity: kind === 'issue' ? left(m.planned, m.used) : m.used })).filter((r) => Number(r.quantity) > 0);
  return (
    <Form
      schema={materialMoveBody}
      initialValues={{ date: todayIso(), note: '', lines: rows }}
      toBody={({ lines, ...v }) => ({ ...blankToNull(v), kind, lines: lines.map((l) => ({ itemId: l.itemId?.id ?? null, quantity: l.quantity || null })) })}
      submitLabel={t(`manufacturing:material.${kind}`)}
      onSubmit={onSubmit}
      onCancel={onCancel}
      fields={[
        { name: 'date', label: t('manufacturing:field.date'), type: 'date', required: true },
        { name: 'note', label: t('manufacturing:field.note'), type: 'text', validation: { maxLength: 300 } },
      ]}
    >
      {({ values, set, errorOf }) => (
        <LineEditor<Row>
          title={t('manufacturing:field.materials')}
          path="lines"
          errorOf={errorOf}
          rows={values.lines}
          onChange={(lines) => set({ lines })}
          newRow={() => ({ itemId: null, quantity: '' })}
          columns={[
            { key: 'itemId', label: t('common:record.item'), render: (l, change, label, error) => <ItemPicker itemType="goods" aria-label={label} aria-invalid={error !== undefined} value={l.itemId} onChange={(itemId) => change({ itemId })} /> },
            { key: 'quantity', label: t('common:record.quantity'), width: 'md:w-32', render: (l, change, label) => <QuantityField aria-label={label} value={l.quantity} onChange={(quantity) => change({ quantity })} /> },
          ]}
        />
      )}
    </Form>
  );
}

export function FinishForm({ order, onSubmit, onCancel }: { order: WorkOrderDetail; onSubmit: (body: FinishBody) => Promise<unknown>; onCancel: () => void }) {
  const { t } = useManufacturingTranslation();
  const seesCost = usePermission('accounting.view');
  return (
    <Form
      schema={finishBody}
      initialValues={{
        date: todayIso(),
        quantity: left(left(order.quantity, order.made), order.scrapped),
        scrapped: '',
        extraCost: order.plannedExtraCost ?? '',
        takeMaterials: true,
        last: false,
        keep: false,
        scrapItem: null as ItemOption | null,
        scrapQuantity: '',
        scrapRate: '',
        lots: [] as LotPick[],
        note: '',
      }}
      toBody={({ keep, scrapItem, scrapQuantity, scrapRate, extraCost, lots, ...v }) => ({
        ...blankToNull(v),
        ...(seesCost ? { extraCost: extraCost || null } : {}),
        ...lotsBody(lots),
        byproduct: keep ? { itemId: scrapItem?.id ?? null, quantity: scrapQuantity || null, rate: scrapRate || null } : null,
      })}
      submitLabel={t('manufacturing:finish.action')}
      onSubmit={onSubmit}
      onCancel={onCancel}
      fields={[
        { name: 'date', label: t('manufacturing:field.date'), type: 'date', required: true },
        { name: 'quantity', label: t('manufacturing:finish.good'), type: 'quantity', required: true },
        { name: 'scrapped', label: t('manufacturing:field.scrapped'), type: 'quantity', hint: t('manufacturing:finish.scrappedHint') },
        { name: 'extraCost', label: t('manufacturing:order.otherCost'), type: 'money', hint: t('manufacturing:finish.extraHint'), show: () => seesCost },
        { name: 'takeMaterials', label: t('manufacturing:finish.take'), type: 'checkbox', wide: true },
        { name: 'last', label: t('manufacturing:finish.last'), type: 'checkbox', wide: true },
        { name: 'keep', label: t('manufacturing:finish.keepScrap'), type: 'checkbox', wide: true },
        { name: 'scrapItem', label: t('manufacturing:finish.scrapItem'), type: 'custom', required: true, wide: true, show: (v) => v.keep, render: ({ value, onChange }) => <ItemPicker itemType="goods" value={value as ItemOption | null} onChange={onChange} /> },
        { name: 'scrapQuantity', label: t('manufacturing:finish.scrapQuantity'), type: 'quantity', required: true, show: (v) => v.keep },
        { name: 'scrapRate', label: t('manufacturing:finish.scrapRate'), type: 'rate', show: (v) => v.keep },
        { name: 'note', label: t('manufacturing:field.note'), type: 'text', validation: { maxLength: 300 }, wide: true },
      ]}
    >
      {({ values, set }) => <LotPicker item={order.item} quantity={values.quantity} direction="in" value={values.lots} onChange={(lots) => set({ lots })} />}
    </Form>
  );
}
