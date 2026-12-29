import { fxSettlementBody, fxShippingBody } from '@books/shared';
import type { FxDocumentDetail, FxSettlementView } from '@books/shared';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { ExportInvoice } from './ExportInvoice.js';
import { fxMoney } from './fx-helpers.js';
import { Gain, SavedRate, StateChip } from './fx.js';
import { CashBankSelect } from '../../entities/bank-account/index.js';
import { getFxDocument, saveFxShipping, settleFxDocument, undoFxDocument, undoFxSettlement } from '../../shared/api/multicurrency.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useFxTranslation } from '../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { ApiErrorState, BackLink, Button, Can, DescriptionList, Drawer, Form, PageSkeleton, PlainTable, ReasonAction, SectionCard, StatusChip, VoucherLink, col, toast } from '../../shared/ui/index.js';

function PaymentForm({ doc: d, onDone }: { doc: FxDocumentDetail; onDone: () => void }) {
  const { t } = useFxTranslation();
  const save = useModuleMutation((body: Parameters<typeof settleFxDocument>[1]) => settleFxDocument(d.id, body));
  return (
    <Form
      schema={fxSettlementBody}
      initialValues={{ date: todayIso(), foreignAmount: d.foreignOpen, rate: '', ledgerId: '', bankCharges: '', reference: '' }}
      onCancel={onDone}
      onSubmit={async (body) => {
        await save.mutateAsync(body);
        toast({ tone: 'success', title: t('common:record.saved') });
        onDone();
      }}
      fields={[
        { name: 'date', label: t('multicurrency:field.date'), type: 'date', required: true },
        { name: 'foreignAmount', label: `${t('multicurrency:field.amount')} (${d.currency})`, type: 'quantity', required: true, hint: t('multicurrency:doc.payHint', { open: fxMoney(d.currency, d.foreignOpen) }) },
        { name: 'rate', label: t('multicurrency:field.rate'), type: 'text', required: true, validation: { maxLength: 15 } },
        { name: 'ledgerId', label: t('multicurrency:field.account'), type: 'custom', required: true, render: ({ value, onChange }) => <CashBankSelect value={value as string} onChange={onChange} /> },
        { name: 'bankCharges', label: t('multicurrency:field.charges'), type: 'money' },
        { name: 'reference', label: t('multicurrency:field.reference'), type: 'text', validation: { maxLength: 60 } },
      ]}
    >
      {({ values, set }) => <SavedRate currency={d.currency} date={values.date} value={values.rate} onUse={(rate) => set({ rate })} />}
    </Form>
  );
}

function ShippingForm({ doc: d, onDone }: { doc: FxDocumentDetail; onDone: () => void }) {
  const { t } = useFxTranslation();
  const save = useModuleMutation((body: Parameters<typeof saveFxShipping>[1]) => saveFxShipping(d.id, body));
  return (
    <Form
      schema={fxShippingBody}
      initialValues={{ country: d.country ?? '', portCode: d.portCode ?? '', shippingBillNumber: d.shippingBillNumber ?? '', shippingBillDate: d.shippingBillDate ?? '', version: d.version }}
      onCancel={onDone}
      onSubmit={async (body) => {
        await save.mutateAsync(body);
        toast({ tone: 'success', title: t('common:record.saved') });
        onDone();
      }}
      fields={[
        { name: 'country', label: t('multicurrency:field.country'), type: 'text', validation: { maxLength: 60 } },
        { name: 'portCode', label: t('multicurrency:field.port'), type: 'text', validation: { maxLength: 6 } },
        { name: 'shippingBillNumber', label: t('multicurrency:field.shippingBill'), type: 'text', validation: { maxLength: 20 } },
        { name: 'shippingBillDate', label: t('multicurrency:field.shippingDate'), type: 'date' },
      ]}
    />
  );
}

/** `/multicurrency/documents/:id`: one invoice or bill, its payments and its printed form. */
export function FxDocumentPage() {
  const { t } = useFxTranslation();
  const { id = '' } = useParams();
  const query = useModuleQuery(['multicurrency', 'document', id], (signal) => getFxDocument(id, signal));
  const [panel, setPanel] = useState<'pay' | 'shipping' | null>(null);
  const undo = useModuleMutation((reason: string) => undoFxDocument(id, reason));
  const undoPayment = useModuleMutation((v: { id: string; reason: string }) => undoFxSettlement(id, v.id, v.reason));
  const close = () => setPanel(null);
  const show = { pay: () => setPanel('pay'), shipping: () => setPanel('shipping') };
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('multicurrency:tab.documents')} />;
  const d = query.data;
  if (!d) return <PageSkeleton variant="detail" />;
  const isInvoice = d.kind === 'invoice';
  const live = d.state !== 'undone';
  const payLabel = t(isInvoice ? 'multicurrency:doc.pay' : 'multicurrency:doc.payOut');
  const unpaid = !d.settlements.some((s) => !s.undone);
  return (
    <div className="flex flex-col gap-4">
      <BackLink to="/multicurrency/documents">{t('multicurrency:doc.back')}</BackLink>
      <SectionCard
        title={d.number}
        description={d.party.name}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StateChip state={d.state} />
            {live && isInvoice ? (
              <Can permission="multicurrency.edit">
                <Button type="button" variant="secondary" onClick={show.shipping}>
                  {t('multicurrency:doc.shipping')}
                </Button>
              </Can>
            ) : null}
            {live && unpaid ? (
              <Can permission="multicurrency.delete">
                <ReasonAction label={t('multicurrency:doc.undo')} body={t('multicurrency:doc.undoBody')} onSubmit={(reason) => undo.mutateAsync(reason)} />
              </Can>
            ) : null}
            {d.state === 'open' || d.state === 'part' ? (
              <Can permission="multicurrency.create">
                <Button type="button" onClick={show.pay}>
                  {payLabel}
                </Button>
              </Can>
            ) : null}
          </div>
        }
      >
        <DescriptionList
          items={[
            { label: t('multicurrency:field.total'), value: fxMoney(d.currency, d.foreignTotal) },
            { label: t('multicurrency:field.open'), value: fxMoney(d.currency, d.foreignOpen) },
            { label: t('multicurrency:field.bookedRate'), value: d.rate },
            { label: t('multicurrency:field.inRupees'), value: formatMoney(d.inrTotal) },
            { label: t('multicurrency:field.date'), value: formatDate(d.date) },
            { label: t('multicurrency:field.treatment'), value: t(`multicurrency:treatment.${d.treatment}`) },
            ...(d.dueDate ? [{ label: t('multicurrency:field.dueDate'), value: formatDate(d.dueDate) }] : []),
            ...(d.supplierBillNumber ? [{ label: t('multicurrency:field.supplierBill'), value: d.supplierBillNumber }] : []),
          ]}
        />
        <Can permission={isInvoice ? 'sales.view' : 'purchase.view'}>
          <Link className="text-sm text-primary hover:underline" to={isInvoice ? `/sales/invoices/${d.documentId}` : `/purchases/bills/${d.documentId}`}>
            {t('multicurrency:doc.original')}
          </Link>
        </Can>
      </SectionCard>
      <SectionCard title={t('multicurrency:doc.payments')}>
        <PlainTable<FxSettlementView>
          tableId="multicurrency.payments"
          rows={d.settlements}
          emptyTitle={t('multicurrency:doc.noPayments')}
          columns={[
            col('date', t('multicurrency:field.date'), (s) => formatDate(s.date), { kind: 'date', mobile: 'title' }),
            col('account', t('multicurrency:field.account'), (s) => (s.reference ? `${s.account}, ${s.reference}` : s.account), { mobile: 'subtitle' }),
            col('amount', t('multicurrency:field.amount'), (s) => fxMoney(d.currency, s.foreignAmount), { kind: 'money' }),
            col('rate', t('multicurrency:field.dayRate'), (s) => s.rate, { kind: 'number' }),
            col('inr', t('multicurrency:field.inRupees'), (s) => formatMoney(s.inrAmount), { kind: 'money' }),
            col('gain', t('multicurrency:field.gain'), (s) => <Gain amount={s.gain} />, { kind: 'money' }),
            col('voucher', t('common:record.viewVoucher'), (s) => <VoucherLink id={s.voucherId} />),
            col('undo', t('common:record.actions'), (s) =>
              s.undone ? (
                <StatusChip tone="neutral">{t('multicurrency:state.undone')}</StatusChip>
              ) : (
                <Can permission="multicurrency.delete">
                  <ReasonAction size="sm" label={t('multicurrency:doc.undoPayment')} onSubmit={(reason) => undoPayment.mutateAsync({ id: s.id, reason })} />
                </Can>
              ),
            ),
          ]}
        />
      </SectionCard>
      {isInvoice && live ? <ExportInvoice doc={d} /> : null}
      <Drawer open={panel === 'pay'} onOpenChange={close} title={payLabel}>
        <PaymentForm doc={d} onDone={close} />
      </Drawer>
      <Drawer open={panel === 'shipping'} onOpenChange={close} title={t('multicurrency:doc.shipping')}>
        <ShippingForm doc={d} onDone={close} />
      </Drawer>
    </div>
  );
}
