import { WORK_ORDER_STATUSES } from '@books/shared';
import type { WorkOrderStatus, WorkOrderView } from '@books/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { WorkOrderForm } from './WorkOrderForm.js';
import { createWorkOrder, listWorkOrders } from '../../shared/api/manufacturing.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useManufacturingTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatQuantity } from '../../shared/lib/money.js';
import { Button, Can, Drawer, FilterBar, RecordTable, SegmentedControl, StatusChip, col, toast } from '../../shared/ui/index.js';

export const ORDER_TONE = { planned: 'neutral', in_progress: 'info', done: 'success', cancelled: 'neutral' } as const satisfies Record<WorkOrderStatus, string>;

/** `/manufacturing/orders`. */
export function WorkOrdersPage() {
  const { t } = useManufacturingTranslation();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: ['show'] });
  const status = list.filters.show ?? 'open';
  const params = { page: list.page, pageSize: list.pageSize, search: list.search || undefined, status };
  const query = useModuleQuery(['manufacturing', 'orders', params], (signal) => listWorkOrders(params, signal));
  const create = useModuleMutation(createWorkOrder);
  return (
    <div className="flex flex-col gap-4">
      <FilterBar
        search={{ value: list.searchInput, onChange: list.setSearchInput, placeholder: t('manufacturing:order.search') }}
        actions={
          <Can permission="manufacturing.create">
            <Button onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" className="h-4 w-4" />
              {t('manufacturing:order.new')}
            </Button>
          </Can>
        }
      >
        <SegmentedControl
          aria-label={t('manufacturing:field.status')}
          options={(['open', ...WORK_ORDER_STATUSES, 'all'] as const).map((v) => ({ value: v, label: t(`manufacturing:status.${v}`) }))}
          value={status}
          onValueChange={(v) => list.setFilter('show', v === 'open' ? null : v)}
        />
      </FilterBar>
      <RecordTable<WorkOrderView>
        tableId="manufacturing.orders"
        query={query}
        list={list}
        what={t('manufacturing:tab.orders')}
        emptyTitle={t('manufacturing:order.emptyTitle')}
        emptyBody={t('manufacturing:order.emptyBody')}
        onRowClick={(r) => navigate(`/manufacturing/orders/${r.id}`)}
        columns={[
          col('item', t('manufacturing:field.item'), (r) => <span className="font-medium">{r.item.name}</span>, { mobile: 'title' }),
          col('code', t('manufacturing:field.code'), (r) => r.code, { mobile: 'subtitle' }),
          col('quantity', t('manufacturing:field.quantity'), (r) => `${formatQuantity(r.quantity)} ${r.unit}`, { kind: 'number' }),
          col('made', t('manufacturing:field.made'), (r) => formatQuantity(r.made), { kind: 'number' }),
          col('dueOn', t('manufacturing:field.dueOn'), (r) => (r.dueOn ? formatDate(r.dueOn) : '—'), { kind: 'date' }),
          col(
            'status',
            t('manufacturing:field.status'),
            (r) => (
              <span className="flex flex-wrap gap-1">
                <StatusChip tone={ORDER_TONE[r.status]}>{t(`manufacturing:status.${r.status}`)}</StatusChip>
                {r.late ? <StatusChip tone="danger">{t('manufacturing:order.late')}</StatusChip> : null}
              </span>
            ),
            { kind: 'status' },
          ),
        ]}
      />
      <Drawer open={adding} onOpenChange={setAdding} title={t('manufacturing:order.new')}>
        <WorkOrderForm
          onCancel={() => setAdding(false)}
          onSubmit={async (body) => {
            const made = await create.mutateAsync(body);
            toast({ tone: 'success', title: t('common:record.saved') });
            navigate(`/manufacturing/orders/${made.id}`);
          }}
        />
      </Drawer>
    </div>
  );
}
