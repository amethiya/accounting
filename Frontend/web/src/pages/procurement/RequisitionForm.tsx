import { requisitionBody } from '@books/shared';
import type { RequisitionBody, RequisitionDetail } from '@books/shared';

import { ItemPicker } from '../../entities/item/index.js';
import type { ItemOption } from '../../entities/item/index.js';
import { useProcurementTranslation } from '../../shared/i18n/index.js';
import { blankToNull } from '../../shared/lib/blank-to-null.js';
import { Input, LineEditor, QuantityField, RateField, Form } from '../../shared/ui/index.js';

interface Row {
  itemId: ItemOption | null;
  quantity: string;
  rate: string;
  note: string;
}
const newRow = (): Row => ({ itemId: null, quantity: '1', rate: '', note: '' });

export function RequisitionForm({ request: r, onSubmit, onCancel }: { request?: RequisitionDetail | undefined; onSubmit: (body: RequisitionBody) => Promise<unknown>; onCancel: () => void }) {
  const { t } = useProcurementTranslation();
  return (
    <Form
      schema={requisitionBody}
      initialValues={{
        title: r?.title ?? '',
        neededBy: r?.neededBy ?? '',
        notes: r?.notes ?? '',
        lines: r ? r.lines.map((l): Row => ({ itemId: { id: l.item.id, name: l.item.name, code: null, unit: l.unit }, quantity: l.quantity, rate: l.rate ?? '', note: l.note ?? '' })) : [newRow()],
      }}
      toBody={({ lines, ...v }) => ({ ...blankToNull(v), lines: lines.map((l) => ({ ...blankToNull({ quantity: l.quantity, rate: l.rate, note: l.note }), itemId: l.itemId?.id ?? null })) })}
      onSubmit={onSubmit}
      onCancel={onCancel}
      fields={[
        { name: 'title', label: t('procurement:field.title'), type: 'text', required: true, validation: { maxLength: 160 } },
        { name: 'neededBy', label: t('procurement:field.neededBy'), type: 'date' },
        { name: 'notes', label: t('procurement:field.notes'), type: 'textarea', validation: { maxLength: 1000 } },
      ]}
    >
      {({ values, set, errorOf }) => (
        <LineEditor<Row>
          title={t('procurement:request.items')}
          path="lines"
          errorOf={errorOf}
          rows={values.lines}
          onChange={(lines) => set({ lines })}
          newRow={newRow}
          columns={[
            {
              key: 'itemId',
              label: t('common:record.item'),
              render: (l, change, label, error) => (
                <ItemPicker aria-label={label} aria-invalid={error !== undefined} value={l.itemId} onChange={(item) => change({ itemId: item, ...(item?.purchaseRate ? { rate: item.purchaseRate } : {}) })} />
              ),
            },
            { key: 'quantity', label: t('common:record.quantity'), width: 'md:w-24', render: (l, change, label) => <QuantityField aria-label={label} value={l.quantity} onChange={(quantity) => change({ quantity })} /> },
            { key: 'rate', label: t('procurement:field.price'), width: 'md:w-32', render: (l, change, label) => <RateField aria-label={label} value={l.rate} onChange={(rate) => change({ rate })} /> },
            { key: 'note', label: t('procurement:field.note'), width: 'md:w-40', render: (l, change, label) => <Input aria-label={label} maxLength={200} value={l.note} onChange={(e) => change({ note: e.target.value })} /> },
          ]}
        />
      )}
    </Form>
  );
}
