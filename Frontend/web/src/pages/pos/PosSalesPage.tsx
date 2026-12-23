import type { PosSaleView } from '@books/shared';
import { useNavigate } from 'react-router-dom';

import { listPosSales } from '../../shared/api/pos.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePosTranslation } from '../../shared/i18n/index.js';
import { formatDateTime } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { FilterBar, RecordTable, SegmentedControl, StatusChip, col } from '../../shared/ui/index.js';

const KINDS = ['all', 'sale', 'return'] as const;

/** `/pos/sales`: every bill and return made at the counter. */
export function PosSalesPage() {
  const { t } = usePosTranslation();
  const navigate = useNavigate();
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: ['kind'] });
  const kind = list.filters.kind ?? 'all';
  const params = { page: list.page, pageSize: list.pageSize, search: list.search || undefined, kind };
  const query = useModuleQuery(['pos', 'sales', params], (signal) => listPosSales(params, signal));
  return (
    <div className="flex flex-col gap-4">
      <FilterBar search={{ value: list.searchInput, onChange: list.setSearchInput, placeholder: t('pos:sale.search') }}>
        <SegmentedControl aria-label={t('pos:tab.sales')} options={KINDS.map((v) => ({ value: v, label: t(`pos:kind.${v}`) }))} value={kind} onValueChange={(v) => list.setFilter('kind', v === 'all' ? null : v)} />
      </FilterBar>
      <RecordTable<PosSaleView>
        tableId="pos.sales"
        query={query}
        list={list}
        what={t('pos:tab.sales')}
        emptyTitle={t('pos:sale.emptyTitle')}
        emptyBody={t('pos:sale.emptyBody')}
        onRowClick={(r) => navigate(`/pos/sales/${r.id}`)}
        columns={[
          col('number', t('pos:field.number'), (r) => <span className="font-medium">{r.number}</span>, { mobile: 'title' }),
          col('at', t('pos:field.time'), (r) => formatDateTime(r.at), { mobile: 'subtitle' }),
          col('customer', t('pos:field.customer'), (r) => r.customer),
          col('person', t('pos:field.person'), (r) => r.person),
          col('methods', t('pos:field.paidBy'), (r) => r.methods.map((m) => t(`pos:method.${m}`)).join(', ') || '—'),
          col('total', t('pos:field.total'), (r) => formatMoney(r.total), { kind: 'money' }),
          col(
            'status',
            t('pos:field.status'),
            (r) => <StatusChip tone={r.undone ? 'neutral' : r.kind === 'return' ? 'warning' : 'success'}>{t(r.undone ? 'pos:sale.undone' : r.kind === 'return' ? 'pos:sale.returned' : 'pos:sale.done')}</StatusChip>,
            { kind: 'status' },
          ),
        ]}
      />
    </div>
  );
}
