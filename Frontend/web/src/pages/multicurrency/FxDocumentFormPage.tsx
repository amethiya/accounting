import { FX_TREATMENTS_OF, fxDocumentBody, fxKind, fxPreview } from '@books/shared';
import type { FxKind } from '@books/shared';
import { Navigate, useNavigate, useParams } from 'react-router-dom';

import { fxMoney, useCurrencyOptions } from './fx-helpers.js';
import { SavedRate } from './fx.js';
import { ItemPicker } from '../../entities/item/index.js';
import type { ItemOption } from '../../entities/item/index.js';
import { PartySelect } from '../../entities/party/index.js';
import type { PartyOption } from '../../entities/party/index.js';
import { createFxDocument } from '../../shared/api/multicurrency.js';
import { useModuleMutation } from '../../shared/hooks/useModuleData.js';
import { useFxTranslation } from '../../shared/i18n/index.js';
import { blankToNull } from '../../shared/lib/blank-to-null.js';
import { todayIso } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { BackLink, LineEditor, QuantityField, PlainNumberField, Form, SectionCard, toast } from '../../shared/ui/index.js';

interface Row {
  itemId: ItemOption | null;
  quantity: string;
  rate: string;
  discountPercent: string;
}
const newRow = (): Row => ({ itemId: null, quantity: '1', rate: '', discountPercent: '' });
const LINES = 'lines';

function DocumentForm({ kind }: { kind: FxKind }) {
  const { t } = useFxTranslation();
  const navigate = useNavigate();
  const create = useModuleMutation(createFxDocument);
  const currencies = useCurrencyOptions();
  const isInvoice = kind === 'invoice';
  return (
    <Form
      columns={3}
      schema={fxDocumentBody}
      initialValues={{
        partyId: null as PartyOption | null,
        date: todayIso(),
        dueDate: '',
        currency: 'USD' as string,
        rate: '',
        treatment: FX_TREATMENTS_OF[kind][0] as string,
        supplierBillNumber: '',
        country: '',
        portCode: '',
        shippingBillNumber: '',
        shippingBillDate: '',
        lines: [newRow()],
      }}
      toBody={({ lines, partyId, ...v }) => ({ ...blankToNull(v), kind, partyId: partyId?.id ?? null, lines: lines.map((l) => ({ quantity: l.quantity, rate: l.rate, discountPercent: l.discountPercent || null, itemId: l.itemId?.id ?? null })) })}
      submitLabel={t('multicurrency:form.save')}
      onCancel={() => navigate('/multicurrency/documents')}
      onSubmit={async (body) => {
        const made = await create.mutateAsync(body);
        toast({ tone: 'success', title: t('common:record.saved') });
        navigate(`/multicurrency/documents/${made.id}`);
      }}
      fields={[
        {
          name: 'partyId',
          label: t(isInvoice ? 'multicurrency:field.customer' : 'multicurrency:field.supplier'),
          type: 'custom',
          required: true,
          hint: t('multicurrency:form.partyHint'),
          render: ({ value, onChange }) => <PartySelect type={isInvoice ? 'customer' : 'supplier'} value={value as PartyOption | null} onChange={onChange} />,
        },
        { name: 'date', label: t('multicurrency:field.date'), type: 'date', required: true },
        { name: 'dueDate', label: t('multicurrency:field.dueDate'), type: 'date' },
        { name: 'currency', label: t('multicurrency:field.currency'), type: 'select', required: true, options: currencies },
        { name: 'rate', label: t('multicurrency:field.rate'), type: 'text', required: true, validation: { maxLength: 15 } },
        { name: 'treatment', label: t('multicurrency:field.treatment'), type: 'select', required: true, options: FX_TREATMENTS_OF[kind].map((v) => ({ value: v, label: t(`multicurrency:treatment.${v}`) })) },
        { name: 'supplierBillNumber', label: t('multicurrency:field.supplierBill'), type: 'text', required: true, validation: { maxLength: 40 }, show: () => !isInvoice },
        { name: 'country', label: t('multicurrency:field.country'), type: 'text', validation: { maxLength: 60 } },
        { name: 'portCode', label: t('multicurrency:field.port'), type: 'text', validation: { maxLength: 6 }, show: () => isInvoice },
        { name: 'shippingBillNumber', label: t('multicurrency:field.shippingBill'), type: 'text', validation: { maxLength: 20 }, show: () => isInvoice },
        { name: 'shippingBillDate', label: t('multicurrency:field.shippingDate'), type: 'date', show: () => isInvoice },
      ]}
    >
      {({ values, set, errorOf }) => {
        const total = fxPreview(values.lines, values.rate);
        return (
          <div className="flex flex-col gap-4">
            <SavedRate currency={values.currency} date={values.date} value={values.rate} onUse={(rate) => set({ rate })} />
            <LineEditor<Row>
              title={t('multicurrency:form.items')}
              path={LINES}
              errorOf={errorOf}
              rows={values.lines}
              onChange={(lines) => set({ lines })}
              newRow={newRow}
              columns={[
                { key: 'itemId', label: t('common:record.item'), render: (l, change, label, error) => <ItemPicker aria-label={label} aria-invalid={error !== undefined} value={l.itemId} onChange={(item) => change({ itemId: item })} /> },
                { key: 'quantity', label: t('common:record.quantity'), width: 'md:w-24', render: (l, change, label) => <QuantityField aria-label={label} value={l.quantity} onChange={(quantity) => change({ quantity })} /> },
                { key: 'rate', label: `${t('multicurrency:field.price')} (${values.currency})`, width: 'md:w-36', render: (l, change, label) => <PlainNumberField aria-label={label} value={l.rate} onChange={(rate) => change({ rate })} /> },
                { key: 'discountPercent', label: t('multicurrency:field.discount'), width: 'md:w-28', render: (l, change, label) => <PlainNumberField aria-label={label} value={l.discountPercent} onChange={(discountPercent) => change({ discountPercent })} /> },
              ]}
              footer={
                <p className="flex flex-wrap justify-end gap-x-3 text-sm text-text">
                  <span>{t('multicurrency:form.before')}</span>
                  <strong className="num">{fxMoney(values.currency, total.foreign)}</strong>
                  <span className="num text-text-muted">{formatMoney(total.inr)}</span>
                </p>
              }
            />
            <p className="text-sm text-text-muted">{t('multicurrency:form.posts')}</p>
          </div>
        );
      }}
    </Form>
  );
}

/** `/multicurrency/documents/new/:kind`. */
export function FxDocumentFormPage() {
  const { t } = useFxTranslation();
  const kind = fxKind.safeParse(useParams().kind);
  if (!kind.success) return <Navigate to="/multicurrency/documents" replace />;
  return (
    <div className="flex flex-col gap-4">
      <BackLink to="/multicurrency/documents">{t('multicurrency:doc.back')}</BackLink>
      <SectionCard title={t(kind.data === 'invoice' ? 'multicurrency:list.newInvoice' : 'multicurrency:list.newBill')}>
        <DocumentForm key={kind.data} kind={kind.data} />
      </SectionCard>
    </div>
  );
}
