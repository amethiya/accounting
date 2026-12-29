import type { PosReport } from '@books/shared';
import { AlertTriangle, Hourglass, ShoppingCart, Undo2 } from 'lucide-react';
import { useState } from 'react';

import { getPosReport } from '../../shared/api/pos.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePosTranslation } from '../../shared/i18n/index.js';
import { isIsoDate, todayIso } from '../../shared/lib/dates.js';
import { formatMoney, formatQuantity } from '../../shared/lib/money.js';
import { ApiErrorState, CardGridSkeleton, FormField, Input, PlainTable, SectionCard, StatCard, col } from '../../shared/ui/index.js';

const ENDS = ['from', 'to'] as const;

/** `/pos/report`. */
export function PosReportPage() {
  const { t } = usePosTranslation();
  const [range, setRange] = useState({ from: todayIso(), to: todayIso() });
  const valid = isIsoDate(range.from) && isIsoDate(range.to) && range.from <= range.to;
  const query = useModuleQuery(['pos', 'report', range], (signal) => getPosReport(range, signal), valid);
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('pos:tab.report')} />;
  const r = query.data;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        {ENDS.map((end) => (
          <FormField key={end} label={t(`pos:report.${end}`)}>
            <Input type="date" value={range[end]} onChange={(e) => setRange((p) => ({ ...p, [end]: e.target.value }))} />
          </FormField>
        ))}
      </div>
      {query.isPending ? <CardGridSkeleton /> : null}
      {r ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard tone="success" icon={ShoppingCart} label={t('pos:report.sales', { count: r.sales })} value={formatMoney(r.salesTotal)} />
          <StatCard tone="warning" icon={Undo2} label={t('pos:report.returns', { count: r.returns })} value={formatMoney(r.returnsTotal)} />
          <StatCard tone="info" icon={Hourglass} label={t('pos:report.onAccount')} value={formatMoney(r.onAccount)} />
          <StatCard tone="danger" icon={AlertTriangle} label={t('pos:report.open', { count: r.openDifferences.count })} value={formatMoney(r.openDifferences.total)} />
        </div>
      ) : null}
      <SectionCard title={t('pos:report.byMethod')}>
        <PlainTable<PosReport['byMethod'][number]>
          tableId="pos.report.method"
          rows={r?.byMethod ?? []}
          loading={query.isLoading}
          getRowId={(m) => m.method}
          emptyTitle={t('pos:report.empty')}
          columns={[col('method', t('pos:field.paidBy'), (m) => t(`pos:method.${m.method}`), { mobile: 'title' }), col('amount', t('pos:field.amount'), (m) => formatMoney(m.amount), { kind: 'money' })]}
        />
      </SectionCard>
      <SectionCard title={t('pos:report.topItems')}>
        <PlainTable<PosReport['topItems'][number]>
          tableId="pos.report.items"
          rows={r?.topItems ?? []}
          loading={query.isLoading}
          getRowId={(i) => i.item.id}
          emptyTitle={t('pos:report.empty')}
          columns={[
            col('item', t('common:record.item'), (i) => i.item.name, { mobile: 'title' }),
            col('quantity', t('common:record.quantity'), (i) => `${formatQuantity(i.quantity)} ${i.unit}`, { kind: 'number' }),
            col('total', t('pos:field.total'), (i) => formatMoney(i.total), { kind: 'money' }),
          ]}
        />
      </SectionCard>
      <SectionCard title={t('pos:report.byPerson')}>
        <PlainTable<PosReport['byPerson'][number]>
          tableId="pos.report.person"
          rows={r?.byPerson ?? []}
          loading={query.isLoading}
          getRowId={(p) => p.person.id}
          emptyTitle={t('pos:report.empty')}
          columns={[
            col('person', t('pos:field.person'), (p) => p.person.name, { mobile: 'title' }),
            col('sales', t('pos:report.bills'), (p) => p.sales, { kind: 'number' }),
            col('total', t('pos:field.total'), (p) => formatMoney(p.total), { kind: 'money' }),
          ]}
        />
      </SectionCard>
    </div>
  );
}
