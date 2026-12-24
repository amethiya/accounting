import type { ProductionReport } from '@books/shared';
import { Hourglass } from 'lucide-react';
import { useState } from 'react';

import { getProductionReport } from '../../shared/api/manufacturing.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useManufacturingTranslation } from '../../shared/i18n/index.js';
import { isIsoDate, todayIso } from '../../shared/lib/dates.js';
import { formatMoney, formatQuantity } from '../../shared/lib/money.js';
import { ApiErrorState, FormField, Input, PlainTable, SectionCard, StatCard, col } from '../../shared/ui/index.js';

const ENDS = ['from', 'to'] as const;

/** `/manufacturing/report`. */
export function ProductionReportPage() {
  const { t } = useManufacturingTranslation();
  const [range, setRange] = useState({ from: `${todayIso().slice(0, 7)}-01`, to: todayIso() });
  const valid = isIsoDate(range.from) && isIsoDate(range.to) && range.from <= range.to;
  const query = useModuleQuery(['manufacturing', 'report', range], (signal) => getProductionReport(range, signal), valid);
  const amount = (v: string | null) => (v === null ? '—' : formatMoney(v));
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('manufacturing:tab.report')} />;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        {ENDS.map((end) => (
          <FormField key={end} label={t(`manufacturing:report.${end}`)}>
            <Input type="date" value={range[end]} onChange={(e) => setRange((p) => ({ ...p, [end]: e.target.value }))} />
          </FormField>
        ))}
      </div>
      {query.data && query.data.inProgress !== null ? <StatCard tone="primary" icon={Hourglass} label={t('manufacturing:report.inProgress')} value={formatMoney(query.data.inProgress)} /> : null}
      <SectionCard title={t('manufacturing:report.made')}>
        <PlainTable<ProductionReport['made'][number]>
          tableId="manufacturing.report.made"
          rows={query.data?.made ?? []}
          loading={query.isLoading}
          getRowId={(r) => r.item.id}
          emptyTitle={t('manufacturing:report.empty')}
          columns={[
            col('item', t('common:record.item'), (r) => r.item.name, { mobile: 'title' }),
            col('quantity', t('manufacturing:field.made'), (r) => `${formatQuantity(r.quantity)} ${r.unit}`, { kind: 'number' }),
            col('scrapped', t('manufacturing:field.scrapped'), (r) => formatQuantity(r.scrapped), { kind: 'number' }),
            col('cost', t('manufacturing:field.cost'), (r) => amount(r.cost), { kind: 'money' }),
            col('perUnit', t('manufacturing:field.unitCost'), (r) => amount(r.perUnit), { kind: 'money' }),
          ]}
        />
      </SectionCard>
      <SectionCard title={t('manufacturing:report.materials')}>
        <PlainTable<ProductionReport['materials'][number]>
          tableId="manufacturing.report.materials"
          rows={query.data?.materials ?? []}
          loading={query.isLoading}
          getRowId={(r) => r.item.id}
          emptyTitle={t('manufacturing:report.empty')}
          columns={[
            col('item', t('common:record.item'), (r) => r.item.name, { mobile: 'title' }),
            col('planned', t('manufacturing:material.planned'), (r) => `${formatQuantity(r.planned)} ${r.unit}`, { kind: 'number' }),
            col('used', t('manufacturing:material.used'), (r) => formatQuantity(r.used), { kind: 'number' }),
            col('extra', t('manufacturing:report.extra'), (r) => formatQuantity(r.extra), { kind: 'number' }),
            col('extraCost', t('manufacturing:report.extraCost'), (r) => amount(r.extraCost), { kind: 'money' }),
          ]}
        />
      </SectionCard>
    </div>
  );
}
