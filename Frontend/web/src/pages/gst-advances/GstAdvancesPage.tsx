import { gstAdvanceBody, gstAdvanceUseBody } from '@books/shared';
import type { GstAdvance, GstAdvanceInvoice, GstAdvanceReceipt, GstAdvanceUse } from '@books/shared';
import { HandCoins } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { StateSelect } from '../../entities/party/index.js';
import { invoicePath } from '../../entities/sales-document/index.js';
import { useAllTaxRates } from '../../entities/tax-rate/index.js';
import { applyGstAdvance, cancelGstAdvance, listGstAdvanceInvoices, listGstAdvanceReceipts, listGstAdvances, recordGstAdvance, undoGstAdvanceUse } from '../../shared/api/gst-advances.js';
import { useAllPermissions } from '../../shared/hooks/useAllPermissions.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { stateName, useGstTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney, formatPercent, sumMoney } from '../../shared/lib/money.js';
import { Alert, ApiErrorState, Button, Drawer, Form, PageHeader, PlainTable, ReasonDialog, SectionCard, StatusChip, VoucherLink, col, toast } from '../../shared/ui/index.js';

const LINK = 'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const TONE = { open: 'info', used: 'success', cancelled: 'neutral' } as const;
const taxOf = (a: Pick<GstAdvance, 'igst' | 'cgst' | 'sgst' | 'cess'>) => sumMoney([a.igst, a.cgst, a.sgst, a.cess]);

/** Says which part of a receipt is an advance for services, and at which rate. The server works the tax out. */
function RecordForm({ receipt, onDone }: { receipt: GstAdvanceReceipt; onDone: () => void }) {
  const { t } = useGstTranslation();
  const rates = useAllTaxRates();
  const save = useModuleMutation(recordGstAdvance);
  const options = rates.taxRates.filter((r) => r.status === 'active' && Number(r.rate) > 0).map((r) => ({ value: r.id, label: r.name }));
  return (
    <Form
      columns={1}
      schema={gstAdvanceBody}
      initialValues={{ voucherId: receipt.voucherId, gross: receipt.available, taxRateId: '', placeOfSupply: receipt.stateCode ?? '', note: '' }}
      submitLabel={t('gst:advances.record')}
      onCancel={onDone}
      onSubmit={async (body) => {
        await save.mutateAsync(body);
        toast({ tone: 'success', title: t('gst:advances.recorded') });
        onDone();
      }}
      fields={[
        { name: 'gross', label: t('gst:advances.field.gross'), type: 'money', required: true, hint: t('gst:advances.hint.gross', { max: formatMoney(receipt.available) }) },
        { name: 'taxRateId', label: t('gst:advances.field.rate'), type: 'select', required: true, options },
        {
          name: 'placeOfSupply',
          label: t('gst:advances.field.place'),
          type: 'custom',
          required: true,
          hint: t('gst:advances.hint.place'),
          render: ({ value, onChange }) => <StateSelect value={value as string} onChange={onChange} aria-label={t('gst:advances.field.place')} />,
        },
        { name: 'note', label: t('gst:advances.field.note'), type: 'text', validation: { maxLength: 200 } },
      ]}
    />
  );
}

/** Takes the advance's tax back in the month of the invoice that covers it. */
function UseForm({ advance, onDone }: { advance: GstAdvance; onDone: () => void }) {
  const { t } = useGstTranslation();
  const invoices = useModuleQuery(['gst-advances', advance.id, 'invoices'], (signal) => listGstAdvanceInvoices(advance.id, signal));
  const save = useModuleMutation((body: Parameters<typeof applyGstAdvance>[1]) => applyGstAdvance(advance.id, body));
  if (invoices.isError) return <ApiErrorState error={invoices.error} onRetry={() => void invoices.refetch()} what={t('gst:advances.invoices')} />;
  const list = invoices.data?.items ?? [];
  if (invoices.data && list.length === 0) return <Alert tone="info" title={t('gst:advances.noInvoices', { party: advance.partyName })} />;
  const label = (i: GstAdvanceInvoice) => `${i.number ?? ''} · ${formatDate(i.date)} · ${formatMoney(i.total)}`;
  return (
    <Form
      columns={1}
      schema={gstAdvanceUseBody}
      initialValues={{ invoiceId: '', gross: advance.left, version: advance.version }}
      submitLabel={t('gst:advances.use')}
      onCancel={onDone}
      onSubmit={async (body) => {
        await save.mutateAsync(body);
        toast({ tone: 'success', title: t('gst:advances.usedToast') });
        onDone();
      }}
      fields={[
        { name: 'invoiceId', label: t('gst:advances.field.invoice'), type: 'select', required: true, options: list.map((i) => ({ value: i.id, label: label(i) })) },
        { name: 'gross', label: t('gst:advances.field.useGross'), type: 'money', required: true, hint: t('gst:advances.hint.use', { max: formatMoney(advance.left) }) },
      ]}
    />
  );
}

type Undo = { kind: 'cancel'; advance: GstAdvance } | { kind: 'use'; advance: GstAdvance; use: GstAdvanceUse };

/** `/gst/advances` (T-6704): receipts that may be advances, and the GST recorded on them until an invoice takes over. */
export function GstAdvancesPage() {
  const { t } = useGstTranslation();
  const receipts = useModuleQuery(['gst-advances', 'receipts'], listGstAdvanceReceipts);
  const advances = useModuleQuery(['gst-advances', 'list'], listGstAdvances);
  const mayRecord = useAllPermissions(['gst.create', 'accounting.approve']);
  const mayUse = useAllPermissions(['gst.edit', 'accounting.approve']);
  const mayUndo = useAllPermissions(['gst.edit', 'accounting.delete']);
  const [recording, setRecording] = useState<GstAdvanceReceipt | null>(null);
  const [using, setUsing] = useState<GstAdvance | null>(null);
  const [undoing, setUndoing] = useState<Undo | null>(null);
  const undo = useModuleMutation((v: { what: Undo; reason: string }) =>
    v.what.kind === 'cancel'
      ? cancelGstAdvance(v.what.advance.id, { reason: v.reason, version: v.what.advance.version })
      : undoGstAdvanceUse(v.what.advance.id, { useId: v.what.use.id, reason: v.reason, version: v.what.advance.version }),
  );
  const forgotten = (advances.data?.items ?? []).filter((a) => a.toUse);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={HandCoins}
        title={t('gst:advances.title')}
        description={t('gst:advances.description')}
        breadcrumbs={
          <Link to="/gst" className="text-sm text-primary underline underline-offset-2">
            {t('gst:settings.back')}
          </Link>
        }
      />
      <Alert tone="info" title={t('gst:advances.servicesOnly')} />
      {forgotten.length > 0 ? <Alert tone="warning" title={t('gst:advances.forgotten', { count: forgotten.length })} /> : null}

      <SectionCard title={t('gst:advances.receipts')} description={t('gst:advances.receiptsHint')}>
        {receipts.isError ? (
          <ApiErrorState error={receipts.error} onRetry={() => void receipts.refetch()} what={t('gst:advances.receipts')} />
        ) : (
          <PlainTable<GstAdvanceReceipt>
            tableId="gst.advances.receipts"
            rows={receipts.data?.items ?? []}
            getRowId={(r) => r.voucherId}
            loading={receipts.isLoading}
            emptyTitle={t('gst:advances.noReceipts')}
            columns={[
              col('party', t('gst:advances.col.customer'), (r) => <span className="font-medium">{r.partyName}</span>, { mobile: 'title' }),
              col('date', t('gst:advances.col.received'), (r) => formatDate(r.date), { kind: 'date', mobile: 'subtitle' }),
              col('number', t('gst:advances.col.receipt'), (r) => r.number ?? ''),
              col('amount', t('gst:advances.col.amount'), (r) => formatMoney(r.amount), { kind: 'money' }),
              col('available', t('gst:advances.col.noInvoice'), (r) => formatMoney(r.available), { kind: 'money' }),
              ...(mayRecord
                ? [
                    col<GstAdvanceReceipt>('action', t('common:record.actions'), (r) => (
                      <Button size="sm" variant="secondary" onClick={() => setRecording(r)}>
                        {t('gst:advances.record')}
                      </Button>
                    )),
                  ]
                : []),
            ]}
          />
        )}
      </SectionCard>

      <SectionCard title={t('gst:advances.list')}>
        {advances.isError ? (
          <ApiErrorState error={advances.error} onRetry={() => void advances.refetch()} what={t('gst:advances.list')} />
        ) : (
          <PlainTable<GstAdvance>
            tableId="gst.advances.list"
            rows={advances.data?.items ?? []}
            loading={advances.isLoading}
            emptyTitle={t('gst:advances.none')}
            columns={[
              col('party', t('gst:advances.col.customer'), (r) => <span className="font-medium">{r.partyName}</span>, { mobile: 'title' }),
              col('date', t('gst:advances.col.received'), (r) => formatDate(r.date), { kind: 'date', mobile: 'subtitle' }),
              col('place', t('gst:advances.field.place'), (r) => stateName(t, r.placeOfSupply)),
              col('gross', t('gst:advances.col.advance'), (r) => formatMoney(r.gross), { kind: 'money' }),
              col('tax', t('gst:advances.col.tax'), (r) => `${formatMoney(taxOf(r))} (${formatPercent(r.taxRate)})`, { kind: 'money' }),
              col('left', t('gst:advances.col.left'), (r) => formatMoney(r.left), { kind: 'money' }),
              col('status', t('gst:advances.col.status'), (r) => <StatusChip tone={r.toUse ? 'warning' : TONE[r.status]}>{t(r.toUse ? 'gst:advances.status.toUse' : `gst:advances.status.${r.status}`)}</StatusChip>, { kind: 'status' }),
              col('uses', t('gst:advances.col.invoices'), (r) =>
                r.uses.length === 0 ? null : (
                  <ul className="flex flex-col gap-1">
                    {r.uses.map((u) => (
                      <li key={u.id} className="flex flex-wrap items-center gap-2">
                        <Link to={invoicePath(u.invoiceId)} className={LINK}>
                          {u.invoiceNumber}
                        </Link>
                        <span className="tabular-nums">{formatMoney(u.gross)}</span>
                        {mayUndo ? (
                          <Button size="sm" variant="ghost" onClick={() => setUndoing({ kind: 'use', advance: r, use: u })}>
                            {t('gst:advances.undo')}
                          </Button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ),
              ),
              col('voucher', t('common:record.viewVoucher'), (r) => <VoucherLink id={r.voucherId} />),
              col('action', t('common:record.actions'), (r) => (
                <div className="flex gap-2">
                  {mayUse && r.status === 'open' ? (
                    <Button size="sm" variant={r.toUse ? 'primary' : 'secondary'} onClick={() => setUsing(r)}>
                      {t('gst:advances.use')}
                    </Button>
                  ) : null}
                  {mayUndo && r.status === 'open' && r.uses.length === 0 ? (
                    <Button size="sm" variant="secondary" onClick={() => setUndoing({ kind: 'cancel', advance: r })}>
                      {t('gst:advances.cancel')}
                    </Button>
                  ) : null}
                </div>
              )),
            ]}
          />
        )}
      </SectionCard>

      <Drawer open={recording !== null} onOpenChange={(o) => (o ? undefined : setRecording(null))} title={t('gst:advances.record')} description={recording ? `${recording.partyName} · ${formatDate(recording.date)}` : undefined}>
        {recording ? <RecordForm receipt={recording} onDone={() => setRecording(null)} /> : null}
      </Drawer>
      <Drawer open={using !== null} onOpenChange={(o) => (o ? undefined : setUsing(null))} title={t('gst:advances.use')} description={t('gst:advances.useBody')}>
        {using ? <UseForm advance={using} onDone={() => setUsing(null)} /> : null}
      </Drawer>
      <ReasonDialog
        open={undoing !== null}
        onOpenChange={(o) => (o ? undefined : setUndoing(null))}
        title={t(undoing?.kind === 'use' ? 'gst:advances.undoTitle' : 'gst:advances.cancelTitle')}
        description={t(undoing?.kind === 'use' ? 'gst:advances.undoBody' : 'gst:advances.cancelBody')}
        reasonLabel={t('common:record.reason')}
        confirmLabel={t(undoing?.kind === 'use' ? 'gst:advances.undo' : 'gst:advances.cancel')}
        cancelLabel={t('common:actions.cancel')}
        onSubmit={async (reason) => {
          if (!undoing) return;
          await undo.mutateAsync({ what: undoing, reason });
          toast({ tone: 'success', title: t('common:record.saved') });
          setUndoing(null);
        }}
      />
    </div>
  );
}
