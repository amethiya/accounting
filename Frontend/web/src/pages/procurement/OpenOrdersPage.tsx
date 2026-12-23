import type { OpenOrderView } from '@books/shared';
import { useNavigate } from 'react-router-dom';

import { listOpenOrders } from '../../shared/api/procurement.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useProcurementTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { FilterBar, RecordTable, SegmentedControl, StatusChip, col } from '../../shared/ui/index.js';

/** `/procurement/receive`: issued orders goods are still coming on. */
export function OpenOrdersPage() {
  const { t } = useProcurementTranslation();
  const navigate = useNavigate();
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: ['show'] });
  const show = list.filters.show === 'late' ? 'late' : 'open';
  const params = { page: list.page, pageSize: list.pageSize, search: list.search || undefined, show };
  const query = useModuleQuery(['procurement', 'orders', params], (signal) => listOpenOrders(params, signal));
  return (
    <div className="flex flex-col gap-4">
      <FilterBar search={{ value: list.searchInput, onChange: list.setSearchInput, placeholder: t('procurement:receive.search') }}>
        <SegmentedControl
          aria-label={t('procurement:receive.show')}
          options={(['open', 'late'] as const).map((v) => ({ value: v, label: t(`procurement:receive.${v}`) }))}
          value={show}
          onValueChange={(v) => list.setFilter('show', v === 'open' ? null : v)}
        />
      </FilterBar>
      <RecordTable<OpenOrderView>
        tableId="procurement.orders"
        query={query}
        list={list}
        what={t('procurement:tab.receive')}
        emptyTitle={t('procurement:receive.emptyTitle')}
        emptyBody={t('procurement:receive.emptyBody')}
        onRowClick={(r) => navigate(`/procurement/receive/${r.id}`)}
        columns={[
          col('number', t('procurement:field.order'), (r) => <span className="font-medium">{r.number}</span>, { mobile: 'title' }),
          col('supplier', t('procurement:field.supplier'), (r) => r.supplier.name, { mobile: 'subtitle' }),
          col('date', t('procurement:field.date'), (r) => formatDate(r.date), { kind: 'date' }),
          col('expectedOn', t('procurement:field.expectedOn'), (r) => (r.expectedOn ? formatDate(r.expectedOn) : '—'), { kind: 'date' }),
          col('progress', t('procurement:receive.progress'), (r) => `${r.receivedPercent}%`, { kind: 'number' }),
          col(
            'flags',
            t('procurement:field.status'),
            (r) => (
              <span className="flex flex-wrap gap-1">
                {r.daysLate > 0 ? <StatusChip tone="danger">{t('procurement:receive.late', { count: r.daysLate })}</StatusChip> : null}
                {r.toBill ? <StatusChip tone="warning">{t('procurement:receive.toBill')}</StatusChip> : null}
              </span>
            ),
            { kind: 'status' },
          ),
        ]}
      />
    </div>
  );
}
