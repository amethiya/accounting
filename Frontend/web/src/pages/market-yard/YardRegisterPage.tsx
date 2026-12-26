import type { YardRegister, YardSaleView } from '@books/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { getYardRegister } from '../../shared/api/market-yard.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useMarketYardTranslation } from '../../shared/i18n/index.js';
import { formatDate, isIsoDate, todayIso } from '../../shared/lib/dates.js';
import { formatMoney, formatQuantity, formatRate } from '../../shared/lib/money.js';
import { Alert, ApiErrorState, FormField, Input, PlainTable, SectionCard, col } from '../../shared/ui/index.js';

const ENDS = ['from', 'to'] as const;

/** `/market-yard/register`: every sale of a period, and what was charged for the yard, labour and commission. */
export function YardRegisterPage() {
  const { t } = useMarketYardTranslation();
  const [range, setRange] = useState({ from: `${todayIso().slice(0, 7)}-01`, to: todayIso() });
  const valid = isIsoDate(range.from) && isIsoDate(range.to) && range.from <= range.to;
  const query = useModuleQuery(['market-yard', 'register', range], (signal) => getYardRegister(range, signal), valid);
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('marketYard:tab.register')} />;
  const report = query.data;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        {ENDS.map((end) => (
          <FormField key={end} label={t(`marketYard:register.${end}`)}>
            <Input type="date" value={range[end]} onChange={(e) => setRange((p) => ({ ...p, [end]: e.target.value }))} />
          </FormField>
        ))}
      </div>
      {report?.cut ? <Alert tone="info" title={t('marketYard:register.cut')} /> : null}
      <PlainTable<YardSaleView>
        tableId="market-yard.register"
        rows={report?.rows ?? []}
        loading={query.isLoading}
        emptyTitle={t('marketYard:register.empty')}
        totals={
          report && report.rows.length > 0
            ? { label: t('marketYard:register.total'), cells: { bags: String(report.totals.bags), weight: formatQuantity(report.totals.weight), amount: formatMoney(report.totals.amount) } }
            : undefined
        }
        columns={[
          col('date', t('marketYard:field.date'), (r) => formatDate(r.date), { kind: 'date' }),
          col('lot', t('marketYard:field.code'), (r) => (
            <Link className="text-primary hover:underline" to={`/market-yard/lots/${r.lot.id}`}>
              {r.lot.code}
            </Link>
          )),
          col('seller', t('marketYard:field.seller'), (r) => r.seller.name, { mobile: 'subtitle' }),
          col('buyer', t('marketYard:field.buyer'), (r) => r.buyer.name, { mobile: 'title' }),
          col('item', t('marketYard:field.item'), (r) => r.item.name),
          col('bags', t('marketYard:field.bags'), (r) => String(r.bags), { kind: 'number' }),
          col('weight', t('marketYard:field.weight'), (r) => formatQuantity(r.weight), { kind: 'number' }),
          col('rate', t('marketYard:field.rate'), (r) => t('marketYard:rateText', { rate: formatRate(r.rate), kg: r.ratePerKg }), { kind: 'money' }),
          col('amount', t('marketYard:field.amount'), (r) => formatMoney(r.amount), { kind: 'money' }),
        ]}
      />
      <SectionCard title={t('marketYard:register.charges')}>
        <PlainTable<YardRegister['charges'][number]>
          tableId="market-yard.register-charges"
          rows={report?.charges ?? []}
          loading={query.isLoading}
          emptyTitle={t('marketYard:register.noCharges')}
          columns={[
            col('name', t('marketYard:charges.name'), (r) => r.name, { mobile: 'title' }),
            col('side', t('marketYard:charges.side'), (r) => t(`marketYard:side.${r.side}`), { mobile: 'subtitle' }),
            col('treatment', t('marketYard:charges.treatment'), (r) => t(`marketYard:treatmentShort.${r.treatment}`)),
            col('goods', t('marketYard:register.goods'), (r) => formatMoney(r.goods), { kind: 'money' }),
            col('amount', t('marketYard:field.amount'), (r) => formatMoney(r.amount), { kind: 'money' }),
          ]}
        />
      </SectionCard>
    </div>
  );
}
