import { YARD_RATE_UNITS, yardSaleBody } from '@books/shared';
import type { ReasonBody, YardLotDetail, YardSaleBody, YardSaleView } from '@books/shared';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { PartySelect } from '../../entities/party/index.js';
import type { PartyOption } from '../../entities/party/index.js';
import { getYardLot, sellYardLot, voidYardLot, voidYardSale } from '../../shared/api/market-yard.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useMarketYardTranslation } from '../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../shared/lib/dates.js';
import { formatMoney, formatQuantity, formatRate, subMoney } from '../../shared/lib/money.js';
import { ApiErrorState, BackLink, Button, Can, DescriptionList, Drawer, Form, PageSkeleton, PlainTable, ReasonDialog, SectionCard, StatusChip, col, toast } from '../../shared/ui/index.js';

function SaleForm({ lot, onDone }: { lot: YardLotDetail; onDone: () => void }) {
  const { t } = useMarketYardTranslation();
  const save = useModuleMutation((body: YardSaleBody) => sellYardLot(lot.id, body));
  const loose = lot.bags === 0;
  return (
    <Form
      schema={yardSaleBody}
      initialValues={{ date: todayIso(), buyerId: null as PartyOption | null, bags: String(lot.bags - lot.soldBags), weight: loose ? subMoney(lot.weight, lot.soldWeight) : '', rate: '', ratePerKg: '100', version: lot.version }}
      toBody={({ buyerId, ...v }) => ({ ...v, buyerId: buyerId?.id ?? null, bags: v.bags === '' ? null : Number(v.bags), ratePerKg: Number(v.ratePerKg) })}
      onCancel={onDone}
      onSubmit={async (body: YardSaleBody) => {
        await save.mutateAsync(body);
        toast({ tone: 'success', title: t('common:record.saved') });
        onDone();
      }}
      fields={[
        { name: 'date', label: t('marketYard:field.date'), type: 'date', required: true },
        { name: 'buyerId', label: t('marketYard:field.buyer'), type: 'custom', required: true, render: ({ value, onChange }) => <PartySelect value={value as PartyOption | null} onChange={onChange} /> },
        { name: 'bags', label: t('marketYard:field.bags'), type: 'number', required: true, show: () => !loose },
        { name: 'weight', label: t('marketYard:field.weight'), type: 'quantity', required: true },
        { name: 'rate', label: t('marketYard:field.rate'), type: 'rate', required: true },
        { name: 'ratePerKg', label: t('marketYard:field.ratePer'), type: 'select', required: true, options: YARD_RATE_UNITS.map((kg) => ({ value: String(kg), label: t(`marketYard:unit.${kg}`) })) },
      ]}
    />
  );
}

/** `/market-yard/lots/:id`: one lot, who bought it and at what rate. */
export function YardLotPage() {
  const { t } = useMarketYardTranslation();
  const { id = '' } = useParams();
  const query = useModuleQuery(['market-yard', 'lot', id], (signal) => getYardLot(id, signal));
  const [selling, setSelling] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [undoing, setUndoing] = useState<YardSaleView | null>(null);
  const cancel = useModuleMutation((body: ReasonBody) => voidYardLot(id, body));
  const undo = useModuleMutation(({ saleId, ...body }: ReasonBody & { saleId: string }) => voidYardSale(saleId, body));
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('marketYard:lots.what')} />;
  const lot = query.data;
  if (!lot) return <PageSkeleton variant="detail" />;
  const left = lot.bags > 0 ? `${lot.bags - lot.soldBags} ${t('marketYard:field.bags')}` : `${formatQuantity(subMoney(lot.weight, lot.soldWeight))} kg`;
  const bill = (b: YardSaleView['buyerBill']) =>
    b ? (
      <Link className="text-primary hover:underline" to={`/market-yard/bills/${b.id}`}>
        {b.code}
      </Link>
    ) : (
      '—'
    );
  return (
    <div className="flex flex-col gap-4">
      <BackLink to="/market-yard/lots">{t('marketYard:lot.back')}</BackLink>
      <SectionCard
        title={`${lot.code} · ${lot.item.name}`}
        description={lot.seller.name}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip tone={lot.status === 'open' ? 'info' : lot.status === 'sold' ? 'success' : 'neutral'}>{t(`marketYard:status.${lot.status}`)}</StatusChip>
            {lot.status !== 'voided' && lot.sales.length === 0 ? (
              <Can permission="sales.delete">
                <Button variant="secondary" onClick={() => setCancelling(true)}>
                  {t('marketYard:lot.cancel')}
                </Button>
              </Can>
            ) : null}
            {lot.status === 'open' ? (
              <Can permission="sales.create">
                <Button onClick={() => setSelling(true)}>{t('marketYard:lot.sell')}</Button>
              </Can>
            ) : null}
          </div>
        }
      >
        <DescriptionList
          items={[
            { label: t('marketYard:field.date'), value: formatDate(lot.date) },
            { label: t('marketYard:field.bags'), value: String(lot.bags) },
            { label: t('marketYard:field.weight'), value: formatQuantity(lot.weight) },
            { label: t('marketYard:field.left'), value: left },
            { label: t('marketYard:field.sold'), value: formatMoney(lot.soldAmount) },
            ...(lot.vehicle ? [{ label: t('marketYard:field.vehicle'), value: lot.vehicle }] : []),
            ...(lot.note ? [{ label: t('marketYard:field.note'), value: lot.note }] : []),
          ]}
        />
      </SectionCard>
      <SectionCard title={t('marketYard:lot.sales')}>
        <PlainTable<YardSaleView>
          tableId="market-yard.lot-sales"
          rows={lot.sales}
          emptyTitle={t('marketYard:lot.noSales')}
          columns={[
            col('date', t('marketYard:field.date'), (r) => formatDate(r.date), { kind: 'date' }),
            col('buyer', t('marketYard:field.buyer'), (r) => r.buyer.name, { mobile: 'title' }),
            col('bags', t('marketYard:field.bags'), (r) => String(r.bags), { kind: 'number' }),
            col('weight', t('marketYard:field.weight'), (r) => formatQuantity(r.weight), { kind: 'number' }),
            col('rate', t('marketYard:field.rate'), (r) => t('marketYard:rateText', { rate: formatRate(r.rate), kg: r.ratePerKg }), { kind: 'money' }),
            col('amount', t('marketYard:field.amount'), (r) => formatMoney(r.amount), { kind: 'money' }),
            col('buyerBill', t('marketYard:bills.buyerTitle'), (r) => bill(r.buyerBill)),
            col('sellerBill', t('marketYard:bills.sellerTitle'), (r) => bill(r.sellerBill)),
            col('actions', t('common:record.actions'), (r) =>
              r.buyerBill === null && r.sellerBill === null ? (
                <Can permission="sales.delete">
                  <Button size="sm" variant="secondary" onClick={() => setUndoing(r)}>
                    {t('marketYard:lot.undoSale')}
                  </Button>
                </Can>
              ) : null,
            ),
          ]}
        />
      </SectionCard>
      <Drawer open={selling} onOpenChange={setSelling} title={t('marketYard:lot.sellTitle', { code: lot.code })}>
        {selling ? <SaleForm lot={lot} onDone={() => setSelling(false)} /> : null}
      </Drawer>
      <ReasonDialog
        open={cancelling}
        onOpenChange={setCancelling}
        tone="danger"
        title={t('marketYard:lot.cancelTitle')}
        description={t('marketYard:lot.cancelBody')}
        reasonLabel={t('common:record.reason')}
        confirmLabel={t('marketYard:lot.cancel')}
        cancelLabel={t('marketYard:lot.keep')}
        onSubmit={async (reason) => {
          await cancel.mutateAsync({ reason, version: lot.version });
          toast({ tone: 'success', title: t('marketYard:lot.cancelled') });
        }}
      />
      <ReasonDialog
        open={undoing !== null}
        onOpenChange={(o) => (o ? undefined : setUndoing(null))}
        title={t('marketYard:lot.undoSaleTitle')}
        description={t('marketYard:lot.undoSaleBody')}
        reasonLabel={t('common:record.reason')}
        confirmLabel={t('marketYard:lot.undoSale')}
        cancelLabel={t('common:actions.cancel')}
        onSubmit={async (reason) => {
          if (!undoing) return;
          await undo.mutateAsync({ saleId: undoing.id, reason, version: undoing.version });
          toast({ tone: 'success', title: t('marketYard:lot.saleUndone') });
        }}
      />
    </div>
  );
}
