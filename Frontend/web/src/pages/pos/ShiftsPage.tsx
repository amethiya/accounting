import type { PosShiftView } from '@books/shared';
import { useNavigate } from 'react-router-dom';

import { listShifts } from '../../shared/api/pos.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePosTranslation } from '../../shared/i18n/index.js';
import { formatDateTime } from '../../shared/lib/dates.js';
import { compareMoney, formatMoney } from '../../shared/lib/money.js';
import { FilterBar, RecordTable, SegmentedControl, StatusChip, col } from '../../shared/ui/index.js';

const SHOW = ['all', 'open', 'differences'] as const;

/** A drawer difference: nothing until counted, plain when it agrees, marked when it does not. */
export function Difference({ shift: s }: { shift: PosShiftView }) {
  const { t } = usePosTranslation();
  if (s.difference === null) return <>{'—'}</>;
  if (compareMoney(s.difference, '0') === 0) return <>{formatMoney(s.difference)}</>;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <StatusChip tone={s.settled ? 'neutral' : 'danger'}>{formatMoney(s.difference)}</StatusChip>
      {s.settled ? <span className="text-sm text-text-muted">{t('pos:shift.settled')}</span> : null}
    </span>
  );
}

/** `/pos/shifts`. */
export function ShiftsPage() {
  const { t } = usePosTranslation();
  const navigate = useNavigate();
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: ['show'] });
  const show = list.filters.show ?? 'all';
  const params = { page: list.page, pageSize: list.pageSize, search: list.search || undefined, show };
  const query = useModuleQuery(['pos', 'shifts', params], (signal) => listShifts(params, signal));
  const amount = (v: string | null) => (v === null ? '—' : formatMoney(v));
  return (
    <div className="flex flex-col gap-4">
      <FilterBar search={{ value: list.searchInput, onChange: list.setSearchInput, placeholder: t('pos:shift.search') }}>
        <SegmentedControl aria-label={t('pos:field.status')} options={SHOW.map((v) => ({ value: v, label: t(`pos:shift.${v}`) }))} value={show} onValueChange={(v) => list.setFilter('show', v === 'all' ? null : v)} />
      </FilterBar>
      <RecordTable<PosShiftView>
        tableId="pos.shifts"
        query={query}
        list={list}
        what={t('pos:tab.shifts')}
        emptyTitle={t('pos:shift.emptyTitle')}
        emptyBody={t('pos:shift.emptyBody')}
        onRowClick={(r) => navigate(`/pos/shifts/${r.id}`)}
        columns={[
          col('person', t('pos:field.person'), (r) => <span className="font-medium">{r.person.name}</span>, { mobile: 'title' }),
          col('code', t('pos:tab.shifts'), (r) => r.code, { mobile: 'subtitle' }),
          col('openedAt', t('pos:shift.opened'), (r) => formatDateTime(r.openedAt)),
          col('closedAt', t('pos:shift.closedAt'), (r) => (r.closedAt ? formatDateTime(r.closedAt) : <StatusChip tone="info">{t('pos:shift.open')}</StatusChip>)),
          col('expected', t('pos:shift.expected'), (r) => amount(r.expectedCash), { kind: 'money' }),
          col('counted', t('pos:shift.counted'), (r) => amount(r.countedCash), { kind: 'money' }),
          col('difference', t('pos:shift.difference'), (r) => <Difference shift={r} />, { kind: 'money' }),
        ]}
      />
    </div>
  );
}
