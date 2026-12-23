import { AlarmClock, CalendarClock, CalendarRange, UserRoundX } from 'lucide-react';

import { BillsView } from './BillsView.js';
import { SuppliersView } from './SuppliersView.js';
import { getSmallSupplierSummary } from '../../shared/api/small-suppliers.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useSmallSuppliersTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Alert, SegmentedControl, StatCard } from '../../shared/ui/index.js';

/** `/purchase/small-suppliers`: bills that must be paid within 15 or 45 days, and which suppliers that covers. */
export function SmallSuppliersPage() {
  const { t } = useSmallSuppliersTranslation();
  const list = useListQueryParams({
    allowedSortKeys: [],
    filterKeys: ['view', 'show'],
  });
  const view = list.filters.view === 'suppliers' ? 'suppliers' : 'bills';
  const summary = useModuleQuery(['small-suppliers', 'summary'], getSmallSupplierSummary);
  const s = summary.data;
  const loading = summary.isLoading;
  const open = (next: 'bills' | 'suppliers', show: string | null) => list.setFilters({ view: next === 'bills' ? null : next, show });
  const bills = (count: number | undefined) => t('smallSuppliers:summary.bills', { count: count ?? 0 });

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          tone={s?.late.count ? 'danger' : 'primary'}
          icon={AlarmClock}
          label={t('smallSuppliers:summary.late')}
          value={formatMoney(s?.late.amount ?? '0')}
          description={bills(s?.late.count)}
          loading={loading}
          onClick={() => open('bills', 'late')}
        />
        <StatCard
          tone={s?.soon.count ? 'warning' : 'primary'}
          icon={CalendarClock}
          label={t('smallSuppliers:summary.soon')}
          value={formatMoney(s?.soon.amount ?? '0')}
          description={bills(s?.soon.count)}
          loading={loading}
          onClick={() => open('bills', 'soon')}
        />
        <StatCard
          tone="info"
          icon={CalendarRange}
          label={t('smallSuppliers:summary.yearEnd', {
            date: s ? formatDate(s.yearEnd) : '—',
          })}
          value={formatMoney(s?.byYearEnd.amount ?? '0')}
          description={bills(s?.byYearEnd.count)}
          loading={loading}
          onClick={() => open('bills', null)}
        />
        <StatCard
          tone="primary"
          icon={UserRoundX}
          label={t('smallSuppliers:summary.notAsked')}
          value={String(s?.notAsked ?? 0)}
          description={t('smallSuppliers:summary.notAskedHint')}
          loading={loading}
          onClick={() => open('suppliers', 'not_asked')}
        />
      </div>
      <Alert tone="info" title={t('smallSuppliers:rule.title')} description={t('smallSuppliers:rule.body')} />
      <SegmentedControl
        className="self-start"
        aria-label={t('smallSuppliers:view.label')}
        options={(['bills', 'suppliers'] as const).map((v) => ({
          value: v,
          label: t(`smallSuppliers:view.${v}`),
        }))}
        value={view}
        onValueChange={(v) => open(v as 'bills' | 'suppliers', null)}
      />
      {view === 'bills' ? <BillsView list={list} onRecord={() => open('suppliers', 'not_asked')} /> : <SuppliersView list={list} />}
    </div>
  );
}
