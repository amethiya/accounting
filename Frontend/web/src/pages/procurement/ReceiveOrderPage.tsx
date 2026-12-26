import { goodsReceiptBody } from '@books/shared';
import type { LotPick, ReceivableOrder } from '@books/shared';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { useGodownOptions } from '../../entities/godown/index.js';
import { LotPicker } from '../../features/pick-lots/index.js';
import { billReceivedGoods, getReceivableOrder, receiveGoods } from '../../shared/api/procurement.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useProcurementTranslation } from '../../shared/i18n/index.js';
import { blankToNull } from '../../shared/lib/blank-to-null.js';
import { formatDate, todayIso } from '../../shared/lib/dates.js';
import { stockQuantityText } from '../../shared/lib/lineUnits.js';
import { lotsBody } from '../../shared/lib/lots.js';
import { formatQuantity, normalizeDecimalInput, subMoney } from '../../shared/lib/money.js';
import { ApiErrorState, BackLink, Can, ConfirmAction, DescriptionList, Input, PlainTable, QuantityField, Form, SectionCard, Skeleton, StatusChip, col, toast } from '../../shared/ui/index.js';

const NONE = 'order';
const LINES = 'lines';
/** What is kept of a delivery line: only that needs a batch. */
const accepted = (row: { received: string; rejected: string }): string => {
  const received = normalizeDecimalInput(row.received, 4);
  return received ? subMoney(received, normalizeDecimalInput(row.rejected, 4) ?? '0') : '';
};

const givesFree = (line: ReceivableOrder['lines'][number]): boolean => Number(line.freeToCome ?? 0) > 0;

/** What came, line by line. Lines already complete are left out; a line that did not come is set to nothing. */
function ReceiveForm({ order }: { order: ReceivableOrder }) {
  const { t } = useProcurementTranslation();
  const navigate = useNavigate();
  const receive = useModuleMutation(receiveGoods);
  const godowns = useGodownOptions();
  const open = order.lines.filter((l) => Number(l.remaining) > 0);
  if (open.length === 0) return <p className="text-sm text-text-muted">{t('procurement:receive.done')}</p>;
  return (
    <Form
      columns={3}
      schema={goodsReceiptBody}
      initialValues={{ date: todayIso(), deliveryNote: '', godownId: NONE as string, notes: '', lines: open.map((l) => ({ orderLineId: l.id, received: l.remaining, rejected: '', free: l.freeToCome ?? '0', reason: '', lots: [] as LotPick[] })) }}
      toBody={({ lines, godownId, ...v }) => ({ ...blankToNull(v), orderId: order.id, godownId: godownId === NONE ? null : godownId, lines: lines.map(({ lots, free, ...l }, i) => ({ ...blankToNull(l), ...(givesFree(open[i]!) ? { free: free || '0' } : {}), ...lotsBody(lots) })) })}
      submitLabel={t('procurement:receive.save')}
      onSubmit={async (body) => {
        const made = await receive.mutateAsync(body);
        toast({ tone: 'success', title: t('common:record.saved') });
        navigate(`/procurement/receipts/${made.id}`);
      }}
      fields={[
        { name: 'date', label: t('procurement:field.date'), type: 'date', required: true },
        { name: 'deliveryNote', label: t('procurement:field.deliveryNote'), type: 'text', validation: { maxLength: 60 } },
        {
          name: 'godownId',
          label: t('procurement:field.godown'),
          type: 'select',
          options: [{ value: NONE, label: t('procurement:receive.asOrder') }, ...(godowns.data?.data ?? []).map((g) => ({ value: g.id, label: g.name }))],
        },
        { name: 'notes', label: t('procurement:field.notes'), type: 'textarea', validation: { maxLength: 1000 } },
      ]}
    >
      {({ values, set, errorOf }) => {
        const missing = errorOf(LINES);
        return (
          <div className="flex flex-col gap-3">
            {open.map((line, i) => {
              const row = values.lines[i]!;
              const change = (patch: Partial<typeof row>) => set({ lines: values.lines.map((l, at) => (at === i ? { ...l, ...patch } : l)) });
              const name = (label: string) => `${label}: ${line.item.name}`;
              const error = errorOf(`lines.${i}.received`) ?? errorOf(`lines.${i}.rejected`) ?? errorOf(`lines.${i}.free`) ?? errorOf(`lines.${i}.reason`);
              return (
                <div key={line.id} className="grid items-end gap-3 rounded-md border border-border p-3 md:grid-cols-[1fr_8rem_8rem_12rem]">
                  <div className="min-w-0 self-center text-sm">
                    <span className="font-medium">{line.item.name}</span>
                    <span className="block text-text-muted">{`${t('procurement:field.accepted')}: ${formatQuantity(line.accepted)} / ${formatQuantity(line.ordered)} ${line.unit}`}</span>
                  </div>
                  <label className="flex flex-col gap-1 text-xs text-text-muted">
                    {t('procurement:field.received')}
                    <QuantityField aria-label={name(t('procurement:field.received'))} value={row.received} onChange={(received) => change({ received })} />
                  </label>
                  <label className="flex flex-col gap-1 text-xs text-text-muted">
                    {t('procurement:field.rejected')}
                    <QuantityField aria-label={name(t('procurement:field.rejected'))} value={row.rejected} onChange={(rejected) => change({ rejected })} />
                  </label>
                  <label className="flex flex-col gap-1 text-xs text-text-muted">
                    {t('procurement:field.reason')}
                    <Input aria-label={name(t('procurement:field.reason'))} maxLength={200} value={row.reason} disabled={!Number(row.rejected)} onChange={(e) => change({ reason: e.target.value })} />
                  </label>
                  {givesFree(line) ? (
                    <label className="flex w-32 flex-col gap-1 text-xs text-text-muted md:col-start-2">
                      {t('procurement:field.free')}
                      <QuantityField aria-label={name(t('procurement:field.free'))} value={row.free} onChange={(free) => change({ free })} />
                    </label>
                  ) : null}
                  <div className="md:col-span-full">
                    <LotPicker item={line.item} quantity={accepted(row) && stockQuantityText({ quantity: accepted(row), freeQuantity: row.free, unitFactor: line.unitFactor ?? '1' })} direction="in" value={row.lots} onChange={(lots) => change({ lots })} />
                  </div>
                  {error ? <p className="text-xs text-danger md:col-span-full">{error}</p> : null}
                </div>
              );
            })}
            {missing ? <p className="text-sm text-danger">{missing}</p> : null}
          </div>
        );
      }}
    </Form>
  );
}

/** `/procurement/receive/:id`: one order, what is still to come, and taking a delivery in. */
export function ReceiveOrderPage() {
  const { t } = useProcurementTranslation();
  const navigate = useNavigate();
  const { id = '' } = useParams();
  const canBill = usePermission('purchase.create');
  const seesPurchase = usePermission('purchase.view');
  const query = useModuleQuery(['procurement', 'order', id], (signal) => getReceivableOrder(id, signal));
  const bill = useModuleMutation(billReceivedGoods);
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('procurement:field.order')} />;
  const o = query.data;
  if (!o) return <Skeleton className="h-64 w-full" />;
  return (
    <div className="flex flex-col gap-4">
      <BackLink to="/procurement/receive">{t('procurement:receive.back')}</BackLink>
      <SectionCard
        title={o.number}
        description={o.supplier.name}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {o.daysLate > 0 ? <StatusChip tone="danger">{t('procurement:receive.late', { count: o.daysLate })}</StatusChip> : null}
            {seesPurchase ? (
              <Link className="text-sm text-primary hover:underline" to={`/purchase/orders/${o.id}`}>
                {t('procurement:receive.openOrder')}
              </Link>
            ) : null}
            {o.toBill && canBill ? (
              <Can permission="procurement.create">
                <ConfirmAction
                  label={t('procurement:receive.bill')}
                  body={t('procurement:receive.billBody')}
                  onConfirm={async () => {
                    const made = await bill.mutateAsync(o.id);
                    navigate(`/purchase/bills/${made.id}`);
                  }}
                />
              </Can>
            ) : null}
          </div>
        }
      >
        <DescriptionList
          items={[
            { label: t('procurement:field.date'), value: formatDate(o.date) },
            { label: t('procurement:field.expectedOn'), value: o.expectedOn ? formatDate(o.expectedOn) : '—' },
            { label: t('procurement:receive.progress'), value: `${o.receivedPercent}%` },
          ]}
        />
        <PlainTable<ReceivableOrder['lines'][number]>
          tableId="procurement.order.lines"
          rows={o.lines}
          emptyTitle=""
          columns={[
            col('item', t('common:record.item'), (l) => l.item.name, { mobile: 'title' }),
            col('ordered', t('procurement:field.ordered'), (l) => `${formatQuantity(l.ordered)} ${l.unit}`, { kind: 'number' }),
            col('accepted', t('procurement:field.accepted'), (l) => formatQuantity(l.accepted), { kind: 'number' }),
            col('billed', t('procurement:field.billed'), (l) => formatQuantity(l.billed), { kind: 'number' }),
          ]}
        />
      </SectionCard>
      <Can permission="procurement.create">
        <SectionCard title={t('procurement:receive.form')} description={t('procurement:receive.formBody')}>
          <ReceiveForm key={o.lines.map((l) => l.accepted).join()} order={o} />
        </SectionCard>
      </Can>
    </div>
  );
}
