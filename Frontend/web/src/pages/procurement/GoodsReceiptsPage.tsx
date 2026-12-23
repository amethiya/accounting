import type { GoodsReceiptView } from '@books/shared';
import { useNavigate } from 'react-router-dom';

import { listGoodsReceipts } from '../../shared/api/procurement.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useProcurementTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { FilterBar, RecordTable, StatusChip, col } from '../../shared/ui/index.js';

/** `/procurement/receipts`. */
export function GoodsReceiptsPage() {
  const { t } = useProcurementTranslation();
  const navigate = useNavigate();
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: [] });
  const params = { page: list.page, pageSize: list.pageSize, search: list.search || undefined };
  const query = useModuleQuery(['procurement', 'receipts', params], (signal) => listGoodsReceipts(params, signal));
  return (
    <div className="flex flex-col gap-4">
      <FilterBar search={{ value: list.searchInput, onChange: list.setSearchInput, placeholder: t('procurement:receipt.search') }} />
      <RecordTable<GoodsReceiptView>
        tableId="procurement.receipts"
        query={query}
        list={list}
        what={t('procurement:tab.receipts')}
        emptyTitle={t('procurement:receipt.emptyTitle')}
        emptyBody={t('procurement:receipt.emptyBody')}
        onRowClick={(r) => navigate(`/procurement/receipts/${r.id}`)}
        columns={[
          col('code', t('procurement:field.code'), (r) => <span className="font-medium">{r.code}</span>, { mobile: 'title' }),
          col('supplier', t('procurement:field.supplier'), (r) => r.supplier.name, { mobile: 'subtitle' }),
          col('date', t('procurement:field.date'), (r) => formatDate(r.date), { kind: 'date' }),
          col('order', t('procurement:field.order'), (r) => r.order.number),
          col('note', t('procurement:field.deliveryNote'), (r) => r.deliveryNote ?? '—'),
          col(
            'status',
            t('procurement:field.status'),
            (r) => (
              <span className="flex flex-wrap gap-1">
                <StatusChip tone={r.status === 'posted' ? 'success' : 'neutral'}>{t(`procurement:receipt.${r.status}`)}</StatusChip>
                {r.rejected ? <StatusChip tone="warning">{t('procurement:receipt.some')}</StatusChip> : null}
              </span>
            ),
            { kind: 'status' },
          ),
        ]}
      />
    </div>
  );
}
