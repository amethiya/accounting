import { JOB_SIDES, JOB_STATUSES } from '@books/shared';
import type { JobOrderView, JobStatus } from '@books/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { JobOrderForm } from './JobOrderForm.js';
import { createJobOrder, listJobOrders } from '../../shared/api/job-work.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useJobWorkTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatQuantity } from '../../shared/lib/money.js';
import { Button, Can, Drawer, FilterBar, RecordTable, SegmentedControl, StatusChip, col, toast } from '../../shared/ui/index.js';

export const JOB_TONE = { planned: 'neutral', in_progress: 'info', done: 'success', cancelled: 'neutral' } as const satisfies Record<JobStatus, string>;
const SIDES = ['all', ...JOB_SIDES] as const;
const STATUSES = ['open', ...JOB_STATUSES, 'all'] as const;

/** `/job-work/orders`: jobs given to others and jobs done for others. */
export function JobOrdersPage() {
  const { t } = useJobWorkTranslation();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: ['side', 'show'] });
  const side = SIDES.find((s) => s === list.filters.side) ?? 'all';
  const status = STATUSES.find((s) => s === list.filters.show) ?? 'open';
  const params = { page: list.page, pageSize: list.pageSize, search: list.search || undefined, side, status };
  const query = useModuleQuery(['job-work', 'orders', params], (signal) => listJobOrders(params, signal));
  const create = useModuleMutation(createJobOrder);
  return (
    <div className="flex flex-col gap-4">
      <FilterBar
        search={{ value: list.searchInput, onChange: list.setSearchInput, placeholder: t('jobWork:order.search') }}
        actions={
          <Can permission="manufacturing.create">
            <Button onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" className="h-4 w-4" />
              {t('jobWork:order.new')}
            </Button>
          </Can>
        }
      >
        <SegmentedControl aria-label={t('jobWork:field.side')} options={SIDES.map((v) => ({ value: v, label: t(`jobWork:side.${v}`) }))} value={side} onValueChange={(v) => list.setFilter('side', v === 'all' ? null : v)} />
        <SegmentedControl aria-label={t('jobWork:field.status')} options={STATUSES.map((v) => ({ value: v, label: t(`jobWork:status.${v}`) }))} value={status} onValueChange={(v) => list.setFilter('show', v === 'open' ? null : v)} />
      </FilterBar>
      <RecordTable<JobOrderView>
        tableId="job-work.orders"
        query={query}
        list={list}
        what={t('jobWork:tab.orders')}
        emptyTitle={t('jobWork:order.emptyTitle')}
        emptyBody={t('jobWork:order.emptyBody')}
        onRowClick={(r) => navigate(`/job-work/orders/${r.id}`)}
        columns={[
          col('party', t('jobWork:field.party'), (r) => <span className="font-medium">{r.party.name}</span>, { mobile: 'title' }),
          col('code', t('jobWork:field.code'), (r) => r.code, { mobile: 'subtitle' }),
          col('side', t('jobWork:field.side'), (r) => t(`jobWork:side.${r.side}`)),
          col('item', t('jobWork:field.item'), (r) => r.item.name),
          col('quantity', t('jobWork:field.quantity'), (r) => `${formatQuantity(r.quantity)} ${r.unit}`, { kind: 'number' }),
          col('finished', t('jobWork:field.finished'), (r) => formatQuantity(r.finished), { kind: 'number' }),
          col('dueOn', t('jobWork:field.dueOn'), (r) => (r.dueOn ? formatDate(r.dueOn) : '—'), { kind: 'date' }),
          col(
            'status',
            t('jobWork:field.status'),
            (r) => (
              <span className="flex flex-wrap gap-1">
                <StatusChip tone={JOB_TONE[r.status]}>{t(`jobWork:status.${r.status}`)}</StatusChip>
                {r.late ? <StatusChip tone="danger">{t('jobWork:order.late')}</StatusChip> : null}
              </span>
            ),
            { kind: 'status' },
          ),
        ]}
      />
      <Drawer open={adding} onOpenChange={setAdding} size="lg" title={t('jobWork:order.new')}>
        <JobOrderForm
          onCancel={() => setAdding(false)}
          onSubmit={async (body) => {
            const made = await create.mutateAsync(body);
            toast({ tone: 'success', title: t('common:record.saved') });
            navigate(`/job-work/orders/${made.id}`);
          }}
        />
      </Drawer>
    </div>
  );
}
