import { JOB_SIDES } from '@books/shared';
import type { JobOutList } from '@books/shared';
import { Truck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { listJobGoodsOut } from '../../shared/api/job-work.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useJobWorkTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney, formatQuantity } from '../../shared/lib/money.js';
import { ApiErrorState, PlainTable, SegmentedControl, StatCard, StatusChip, col } from '../../shared/ui/index.js';

/** Goods due back within this many days are marked. */
const SOON_DAYS = 60;
type Row = JobOutList['rows'][number];

/** `/job-work/out`: our material with job workers, or customers' material with us, oldest first. */
export function JobOutPage() {
  const { t } = useJobWorkTranslation();
  const navigate = useNavigate();
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: ['side'] });
  const side = JOB_SIDES.find((s) => s === list.filters.side) ?? 'sent';
  const query = useModuleQuery(['job-work', 'out', side], (signal) => listJobGoodsOut(side, signal));
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('jobWork:tab.out')} />;
  const chip = (r: Row) =>
    r.daysLeft < 0 ? <StatusChip tone="danger">{t('jobWork:out.overdue')}</StatusChip> : r.daysLeft <= SOON_DAYS ? <StatusChip tone="warning">{t('jobWork:out.daysLeft', { count: r.daysLeft })}</StatusChip> : <StatusChip tone="success">{t('jobWork:out.daysLeft', { count: r.daysLeft })}</StatusChip>;
  return (
    <div className="flex flex-col gap-4">
      <SegmentedControl aria-label={t('jobWork:field.side')} options={JOB_SIDES.map((s) => ({ value: s, label: t(`jobWork:out.${s}`) }))} value={side} onValueChange={(v) => list.setFilter('side', v === 'sent' ? null : v)} />
      {query.data?.totalValue ? <StatCard tone="primary" icon={Truck} label={t('jobWork:out.totalValue')} value={formatMoney(query.data.totalValue)} /> : null}
      <p className="text-sm text-text-muted">{t(`jobWork:out.body.${side}`)}</p>
      <PlainTable<Row>
        tableId="job-work.out"
        rows={query.data?.rows ?? []}
        loading={query.isLoading}
        getRowId={(r) => `${r.order.id}${r.item.id}`}
        onRowClick={(r) => navigate(`/job-work/orders/${r.order.id}`)}
        emptyTitle={t('jobWork:out.empty')}
        columns={[
          col('party', t('jobWork:field.party'), (r) => <span className="font-medium">{r.party.name}</span>, { mobile: 'title' }),
          col('order', t('jobWork:field.code'), (r) => r.order.code, { mobile: 'subtitle' }),
          col('item', t('common:record.item'), (r) => r.item.name),
          col('quantity', t('common:record.quantity'), (r) => `${formatQuantity(r.quantity)} ${r.unit}`, { kind: 'number' }),
          col('since', t('jobWork:out.since'), (r) => formatDate(r.since), { kind: 'date' }),
          col('returnBy', t('jobWork:out.returnBy'), (r) => formatDate(r.returnBy), { kind: 'date' }),
          col('left', t('jobWork:out.left'), chip, { kind: 'status' }),
          ...(query.data?.totalValue ? [col<Row>('value', t('jobWork:challan.value'), (r) => (r.value === null ? '—' : formatMoney(r.value)), { kind: 'money' })] : []),
        ]}
      />
    </div>
  );
}
