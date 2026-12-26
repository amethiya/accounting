import { YARD_SIDES } from '@books/shared';
import type { YardBillView } from '@books/shared';
import { useNavigate } from 'react-router-dom';

import { listYardBills } from '../../shared/api/market-yard.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useMarketYardTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { RecordTable, SegmentedControl, StatusChip, col } from '../../shared/ui/index.js';

/** `/market-yard/bills`: bills to buyers and sale statements for sellers. */
export function YardBillsPage() {
  const { t } = useMarketYardTranslation();
  const navigate = useNavigate();
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: ['side'] });
  const side = YARD_SIDES.find((s) => s === list.filters.side);
  const params = { page: list.page, pageSize: list.pageSize, search: list.search || undefined, side };
  const query = useModuleQuery(['market-yard', 'bills', params], (signal) => listYardBills(params, signal));
  return (
    <RecordTable<YardBillView>
      tableId="market-yard.bills"
      query={query}
      list={list}
      what={t('marketYard:bills.what')}
      searchPlaceholder={t('marketYard:bills.search')}
      emptyTitle={t('marketYard:bills.emptyTitle')}
      emptyBody={t('marketYard:bills.emptyBody')}
      onRowClick={(r) => navigate(`/market-yard/bills/${r.id}`)}
      toolbarStart={
        <SegmentedControl
          aria-label={t('marketYard:bills.side')}
          options={[{ value: 'both', label: t('marketYard:bills.both') }, ...YARD_SIDES.map((s) => ({ value: s, label: t(`marketYard:side.${s}`) }))]}
          value={side ?? 'both'}
          onValueChange={(v) => list.setFilter('side', v === 'both' ? null : v)}
        />
      }
      columns={[
        col('code', t('marketYard:bills.code'), (r) => <span className="font-medium">{r.code}</span>),
        col('date', t('marketYard:field.date'), (r) => formatDate(r.date), { kind: 'date' }),
        col('party', t('marketYard:field.party'), (r) => r.party.name, { mobile: 'title' }),
        col('side', t('marketYard:bills.side'), (r) => t(`marketYard:sideOne.${r.side}`), { mobile: 'subtitle' }),
        col('goods', t('marketYard:bills.goods'), (r) => formatMoney(r.goods), { kind: 'money' }),
        col('charges', t('marketYard:bills.charges'), (r) => formatMoney(r.chargesTotal), { kind: 'money' }),
        col('total', t('marketYard:bills.total'), (r) => formatMoney(r.total), { kind: 'money' }),
        col('status', t('marketYard:field.status'), (r) => (r.voided ? <StatusChip tone="neutral">{t('marketYard:status.voided')}</StatusChip> : null), { kind: 'status' }),
      ]}
    />
  );
}
