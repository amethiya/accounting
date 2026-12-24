import { JOB_SIDES, jobOrderBody } from '@books/shared';
import type { JobOrderBody, JobOrderDetail, JobSide } from '@books/shared';

import { useGodownOptions } from '../../entities/godown/index.js';
import { ItemPicker } from '../../entities/item/index.js';
import type { ItemOption } from '../../entities/item/index.js';
import { PartySelect } from '../../entities/party/index.js';
import type { PartyOption } from '../../entities/party/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useJobWorkTranslation } from '../../shared/i18n/index.js';
import { blankToNull } from '../../shared/lib/blank-to-null.js';
import { LineEditor, QuantityField, Form, SegmentedControl } from '../../shared/ui/index.js';

const MAIN = 'main';
const store = (value: string): string | null => (value === MAIN ? null : value);

interface Row {
  itemId: ItemOption | null;
  quantity: string;
}
const newRow = (): Row => ({ itemId: null, quantity: '' });
const option = (item: { id: string; name: string }, unit: string): ItemOption => ({ ...item, code: null, unit });

/** A job to be done: by whom or for whom, what is to be made, and the material it needs. */
export function JobOrderForm({ order: o, onSubmit, onCancel }: { order?: JobOrderDetail | undefined; onSubmit: (body: JobOrderBody) => Promise<unknown>; onCancel: () => void }) {
  const { t } = useJobWorkTranslation();
  const seesCost = usePermission('accounting.view');
  const godowns = useGodownOptions();
  const stores = [{ value: MAIN, label: t('jobWork:order.mainStore') }, ...(godowns.data?.data ?? []).map((g) => ({ value: g.id, label: g.name }))];
  const severalStores = stores.length > 2;
  const [first = 'sent'] = JOB_SIDES;
  return (
    <Form
      schema={jobOrderBody}
      initialValues={{
        side: o?.side ?? (first as JobSide),
        partyId: o ? o.party : (null as PartyOption | null),
        itemId: o ? option(o.item, o.unit) : (null as ItemOption | null),
        quantity: o?.quantity ?? '',
        rate: o?.rate ?? '',
        dueOn: o?.dueOn ?? '',
        fromGodownId: o?.fromGodownId ?? MAIN,
        toGodownId: o?.toGodownId ?? MAIN,
        notes: o?.notes ?? '',
        materials: o ? o.materials.map((m): Row => ({ itemId: option(m.item, m.unit), quantity: m.planned })) : [newRow()],
      }}
      // A job worker is a supplier and the other side a customer, so a name picked for one does not fit the other.
      derive={(patch, values) => (patch.side && patch.side !== values.side ? { ...patch, partyId: null } : patch)}
      toBody={({ partyId, itemId, rate, fromGodownId, toGodownId, materials, ...v }) => ({
        ...blankToNull(v),
        ...(seesCost ? { rate: rate || null } : {}),
        partyId: partyId?.id ?? null,
        itemId: itemId?.id ?? null,
        fromGodownId: store(fromGodownId),
        toGodownId: store(toGodownId),
        materials: materials.map((m) => ({ itemId: m.itemId?.id ?? null, quantity: m.quantity || null })),
      })}
      onSubmit={onSubmit}
      onCancel={onCancel}
      fields={[
        {
          name: 'side',
          label: t('jobWork:field.side'),
          type: 'custom',
          wide: true,
          disabled: o !== undefined,
          show: () => o === undefined,
          render: ({ value, onChange }) => <SegmentedControl aria-label={t('jobWork:field.side')} options={JOB_SIDES.map((s) => ({ value: s, label: t(`jobWork:side.${s}`) }))} value={value as JobSide} onValueChange={onChange} />,
        },
        {
          name: 'partyId',
          label: t('jobWork:field.party'),
          type: 'custom',
          required: true,
          wide: true,
          render: ({ value, onChange, values }) => <PartySelect type={values.side === 'sent' ? 'supplier' : 'customer'} value={value as PartyOption | null} onChange={onChange} />,
        },
        { name: 'itemId', label: t('jobWork:field.item'), type: 'custom', required: true, render: ({ value, onChange }) => <ItemPicker itemType="goods" value={value as ItemOption | null} onChange={onChange} /> },
        { name: 'quantity', label: t('jobWork:field.quantity'), type: 'quantity', required: true },
        { name: 'rate', label: t('jobWork:field.rate'), type: 'money', hint: t('jobWork:order.rateHint'), show: () => seesCost },
        { name: 'dueOn', label: t('jobWork:field.dueOn'), type: 'date' },
        { name: 'fromGodownId', label: t('jobWork:field.from'), type: 'select', options: stores, show: () => severalStores },
        { name: 'toGodownId', label: t('jobWork:field.to'), type: 'select', options: stores, show: (v) => severalStores && v.side === 'sent' },
        { name: 'notes', label: t('jobWork:field.notes'), type: 'textarea', validation: { maxLength: 1000 } },
      ]}
    >
      {({ values, set, errorOf }) => (
        <LineEditor<Row>
          title={t(`jobWork:order.materials.${values.side}`)}
          path="materials"
          errorOf={errorOf}
          rows={values.materials}
          onChange={(materials) => set({ materials })}
          newRow={newRow}
          columns={[
            { key: 'itemId', label: t('common:record.item'), render: (l, change, label, error) => <ItemPicker itemType="goods" aria-label={label} aria-invalid={error !== undefined} value={l.itemId} onChange={(itemId) => change({ itemId })} /> },
            { key: 'quantity', label: t('common:record.quantity'), width: 'md:w-32', render: (l, change, label) => <QuantityField aria-label={label} value={l.quantity} onChange={(quantity) => change({ quantity })} /> },
          ]}
        />
      )}
    </Form>
  );
}
