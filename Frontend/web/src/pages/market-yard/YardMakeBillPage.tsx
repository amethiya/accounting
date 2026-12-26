import { YARD_BILL_MAX_SALES } from '@books/shared';
import type { YardBillPreview, YardSaleView, YardSide } from '@books/shared';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { createYardBill, listYardCharges, listYardUnbilled, previewYardBill } from '../../shared/api/market-yard.js';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { translateApiError, useMarketYardTranslation } from '../../shared/i18n/index.js';
import { formatDate, isIsoDate, todayIso } from '../../shared/lib/dates.js';
import { formatMoney, formatQuantity, formatRate, isPositiveMoney } from '../../shared/lib/money.js';
import { Alert, ApiErrorState, BackLink, Button, Checkbox, DescriptionList, FormField, Input, PlainTable, QuantityField, SectionCard, Skeleton, col, toast } from '../../shared/ui/index.js';

/** The figures of a bill: goods, each charge, and what is paid or received. */
export function BillFigures({ side, bill }: { side: YardSide; bill: Pick<YardBillPreview, 'goods' | 'charges' | 'chargesTotal' | 'total'> }) {
  const { t } = useMarketYardTranslation();
  return (
    <DescriptionList
      items={[
        { label: t('marketYard:toBill.goods'), value: formatMoney(bill.goods) },
        ...bill.charges.map((c) => ({ label: c.name, value: formatMoney(c.amount) })),
        { label: t(`marketYard:toBill.chargesTotal.${side}`), value: formatMoney(bill.chargesTotal) },
        { label: t(`marketYard:toBill.total.${side}`), value: <strong>{formatMoney(bill.total)}</strong> },
      ]}
    />
  );
}

/** `/market-yard/to-bill/:side/:partyId`: pick the sales and charges, see the bill, then save it. */
export function YardMakeBillPage() {
  const { t } = useMarketYardTranslation();
  const navigate = useNavigate();
  const { partyId = '', side: sideParam } = useParams();
  const side: YardSide = sideParam === 'seller' ? 'seller' : 'buyer';
  const sales = useModuleQuery(['market-yard', 'unbilled', side, partyId], (signal) => listYardUnbilled(side, partyId, signal));
  const charges = useModuleQuery(['market-yard', 'charges'], listYardCharges);
  const [date, setDate] = useState(todayIso());
  const [note, setNote] = useState('');
  /** Only what the person changed: rows and charges start ticked, at their usual rate. */
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [rates, setRates] = useState<Readonly<Record<string, string>>>({});
  const save = useModuleMutation(createYardBill);

  const rows = (sales.data?.data ?? []).slice(0, YARD_BILL_MAX_SALES);
  const all = (charges.data?.data ?? []).filter((c) => c.side === side && c.status === 'active');
  const used = all.filter((c) => !off.has(c.id)).map((c) => ({ chargeId: c.id, rate: rates[c.id] ?? c.rate }));
  const saleIds = rows.filter((r) => !skipped.has(r.id)).map((r) => r.id);
  const body = { side, partyId, date, saleIds, charges: used };
  const valid = isIsoDate(date) && saleIds.length > 0 && used.every((c) => isPositiveMoney(c.rate)) && !charges.isLoading;
  const asked = useDebouncedValue(JSON.stringify(body), 300);
  const settled = asked === JSON.stringify(body);
  const preview = useModuleQuery(['market-yard', 'preview', asked], () => previewYardBill(JSON.parse(asked) as typeof body), valid && settled);

  const failed = sales.error ?? charges.error;
  if (failed) return <ApiErrorState error={failed} onRetry={() => void Promise.all([sales.refetch(), charges.refetch()])} what={t('marketYard:toBill.what')} />;
  if (sales.isLoading || charges.isLoading) return <Skeleton className="h-64 w-full" />;
  const party = rows[0]?.[side].name ?? '';
  const other = side === 'buyer' ? 'seller' : 'buyer';
  const toggle = (set: ReadonlySet<string>, id: string) => {
    const next = new Set(set);
    if (!next.delete(id)) next.add(id);
    return next;
  };
  const problem = save.error ?? preview.error;

  return (
    <div className="flex flex-col gap-4">
      <BackLink to={side === 'seller' ? '/market-yard/to-bill?side=seller' : '/market-yard/to-bill'}>{t('marketYard:toBill.what')}</BackLink>
      <SectionCard title={party ? t(`marketYard:toBill.title.${side}`, { name: party }) : t('marketYard:toBill.empty')}>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label={t('marketYard:toBill.date')} required>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </FormField>
          <FormField label={t('marketYard:field.note')}>
            <Input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
          </FormField>
        </div>
      </SectionCard>
      <SectionCard title={t('marketYard:toBill.pickSales')}>
        <PlainTable<YardSaleView>
          tableId="market-yard.bill-sales"
          rows={rows}
          emptyTitle={t('marketYard:toBill.empty')}
          selection={{
            selectedIds: new Set(saleIds),
            onSelectedIdsChange: (ids) => setSkipped(new Set(rows.filter((r) => !ids.has(r.id)).map((r) => r.id))),
            getRowLabel: (r) => t('marketYard:toBill.select', { code: r.lot.code }),
          }}
          columns={[
            col('lot', t('marketYard:field.code'), (r) => r.lot.code, { mobile: 'title' }),
            col('date', t('marketYard:field.date'), (r) => formatDate(r.date), { kind: 'date' }),
            col('other', t(`marketYard:field.${other}`), (r) => r[other].name),
            col('item', t('marketYard:field.item'), (r) => r.item.name, { mobile: 'subtitle' }),
            col('bags', t('marketYard:field.bags'), (r) => String(r.bags), { kind: 'number' }),
            col('weight', t('marketYard:field.weight'), (r) => formatQuantity(r.weight), { kind: 'number' }),
            col('rate', t('marketYard:field.rate'), (r) => t('marketYard:rateText', { rate: formatRate(r.rate), kg: r.ratePerKg }), { kind: 'money' }),
            col('amount', t('marketYard:field.amount'), (r) => formatMoney(r.amount), { kind: 'money' }),
          ]}
        />
      </SectionCard>
      <SectionCard title={t('marketYard:toBill.pickCharges')}>
        {all.length === 0 ? <p className="text-sm text-text-muted">{t('marketYard:toBill.noCharges')}</p> : null}
        <div className="flex flex-col gap-3">
          {all.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center gap-3">
              <Checkbox className="w-56" checked={!off.has(c.id)} onChange={() => setOff(toggle(off, c.id))} aria-label={t('marketYard:toBill.use', { name: c.name })} label={c.name} />
              <div className="w-36">
                <QuantityField aria-label={t('marketYard:toBill.rateOf', { name: c.name })} disabled={off.has(c.id)} value={rates[c.id] ?? c.rate} onChange={(rate) => setRates({ ...rates, [c.id]: rate })} />
              </div>
              <span className="text-sm text-text-muted">{t(`marketYard:basis.${c.basis}`)}</span>
            </div>
          ))}
        </div>
      </SectionCard>
      {saleIds.length === 0 && rows.length > 0 ? <Alert tone="info" title={t('marketYard:toBill.pickOne')} /> : null}
      {problem ? <Alert tone="danger" title={translateApiError(problem)} /> : null}
      {preview.data && valid && !preview.error ? (
        <SectionCard title={t('common:record.total')}>
          <BillFigures side={side} bill={preview.data} />
        </SectionCard>
      ) : null}
      <div className="flex justify-end">
        <Button
          type="button"
          loading={save.isPending}
          disabled={!valid || !settled || preview.isFetching || !preview.data || preview.isError}
          onClick={() =>
            save.mutate(
              { ...body, note: note.trim() || null },
              {
                onSuccess: (bill) => {
                  toast({ tone: 'success', title: t('marketYard:toBill.saved', { code: bill.code }) });
                  navigate(`/market-yard/bills/${bill.id}`);
                },
              },
            )
          }
        >
          {t('marketYard:toBill.make')}
        </Button>
      </div>
    </div>
  );
}
