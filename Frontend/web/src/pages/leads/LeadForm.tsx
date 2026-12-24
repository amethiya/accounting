import { LEAD_SOURCES, leadBody } from '@books/shared';
import type { LeadBody, LeadDetail } from '@books/shared';

import { ItemPicker } from '../../entities/item/index.js';
import type { ItemOption } from '../../entities/item/index.js';
import { listLeadPeople } from '../../shared/api/crm.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useLeadsTranslation } from '../../shared/i18n/index.js';
import { blankToNull } from '../../shared/lib/blank-to-null.js';
import { LineEditor, QuantityField, RateField, Form } from '../../shared/ui/index.js';

interface WantedRow {
  itemId: ItemOption | null;
  quantity: string;
  rate: string;
}

/** Add or edit a lead, with the items they asked about. */
export function LeadForm({ lead, onSubmit, onCancel }: { lead?: LeadDetail | undefined; onSubmit: (body: LeadBody) => Promise<unknown>; onCancel: () => void }) {
  const { t } = useLeadsTranslation();
  const people = useModuleQuery(['leads', 'people'], listLeadPeople);
  const owners = people.data?.data ?? [];
  return (
    <Form
      schema={leadBody}
      initialValues={{
        name: lead?.name ?? '',
        contactName: lead?.contactName ?? '',
        phone: lead?.phone ?? '',
        email: lead?.email ?? '',
        city: lead?.city ?? '',
        source: (lead?.source ?? 'referral') as string,
        ownerId: lead?.owner?.id ?? '',
        expectedValue: lead?.expectedValue ?? '',
        expectedOn: lead?.expectedOn ?? '',
        notes: lead?.notes ?? '',
        items: (lead?.items ?? []).map((i): WantedRow => ({ itemId: i.item, quantity: i.quantity, rate: i.rate })),
      }}
      toBody={({ items, ...v }) => ({ ...blankToNull(v), items: items.map((i) => ({ itemId: i.itemId?.id ?? null, quantity: i.quantity, rate: i.rate || '0' })) })}
      onSubmit={onSubmit}
      onCancel={onCancel}
      fields={[
        { name: 'name', label: t('leads:field.name'), type: 'text', required: true, validation: { maxLength: 160 } },
        { name: 'contactName', label: t('leads:field.contactName'), type: 'text', validation: { maxLength: 120 } },
        { name: 'phone', label: t('leads:field.phone'), type: 'phone', validation: { maxLength: 30 } },
        { name: 'email', label: t('leads:field.email'), type: 'email' },
        { name: 'city', label: t('leads:field.city'), type: 'text', validation: { maxLength: 80 } },
        { name: 'source', label: t('leads:field.source'), type: 'select', required: true, options: LEAD_SOURCES.map((s) => ({ value: s, label: t(`leads:source.${s}`) })) },
        { name: 'ownerId', label: t('leads:field.owner'), type: 'select', options: owners.map((p) => ({ value: p.id, label: p.name })) },
        { name: 'expectedValue', label: t('leads:field.expectedValue'), type: 'money' },
        { name: 'expectedOn', label: t('leads:field.expectedOn'), type: 'date' },
        { name: 'notes', label: t('leads:field.notes'), type: 'textarea' },
      ]}
    >
      {({ values, set, errorOf }) => (
        <LineEditor<WantedRow>
          title={t('leads:field.items')}
          path="items"
          errorOf={errorOf}
          rows={values.items}
          onChange={(items) => set({ items })}
          newRow={() => ({ itemId: null, quantity: '1', rate: '' })}
          columns={[
            {
              key: 'itemId',
              label: t('common:record.item'),
              render: (r, change, label, error) => <ItemPicker aria-label={label} aria-invalid={error !== undefined} value={r.itemId} onChange={(item) => change({ itemId: item, ...(item?.saleRate ? { rate: item.saleRate } : {}) })} />,
            },
            { key: 'quantity', label: t('common:record.quantity'), width: 'md:w-28', render: (r, change, label) => <QuantityField aria-label={label} value={r.quantity} onChange={(quantity) => change({ quantity })} /> },
            { key: 'rate', label: t('common:record.rate'), width: 'md:w-32', render: (r, change, label) => <RateField aria-label={label} value={r.rate} onChange={(rate) => change({ rate })} /> },
          ]}
        />
      )}
    </Form>
  );
}
