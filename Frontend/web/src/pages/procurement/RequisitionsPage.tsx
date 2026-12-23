import { REQUISITION_STATUSES } from '@books/shared';
import type { RequisitionStatus, RequisitionView } from '@books/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { RequisitionForm } from './RequisitionForm.js';
import { createRequisition, listRequisitions } from '../../shared/api/procurement.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useProcurementTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Button, Can, Drawer, FilterBar, RecordTable, Select, StatusChip, col, toast } from '../../shared/ui/index.js';

export const REQUEST_TONE = { draft: 'neutral', submitted: 'warning', approved: 'info', ordered: 'success', rejected: 'danger', cancelled: 'neutral' } as const satisfies Record<RequisitionStatus, string>;

/** `/procurement/requests`. */
export function RequisitionsPage() {
  const { t } = useProcurementTranslation();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: ['show'] });
  const status = list.filters.show ?? 'all';
  const params = { page: list.page, pageSize: list.pageSize, search: list.search || undefined, status };
  const query = useModuleQuery(['procurement', 'requests', params], (signal) => listRequisitions(params, signal));
  const create = useModuleMutation(createRequisition);
  return (
    <div className="flex flex-col gap-4">
      <FilterBar
        search={{ value: list.searchInput, onChange: list.setSearchInput, placeholder: t('procurement:request.search') }}
        actions={
          <Can permission="procurement.create">
            <Button onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" className="h-4 w-4" />
              {t('procurement:request.new')}
            </Button>
          </Can>
        }
      >
        <Select
          aria-label={t('procurement:field.status')}
          options={(['all', ...REQUISITION_STATUSES] as const).map((v) => ({ value: v, label: t(`procurement:status.${v}`) }))}
          value={status}
          onValueChange={(v) => list.setFilter('show', v === 'all' ? null : v)}
        />
      </FilterBar>
      <RecordTable<RequisitionView>
        tableId="procurement.requests"
        query={query}
        list={list}
        what={t('procurement:tab.requests')}
        emptyTitle={t('procurement:request.emptyTitle')}
        emptyBody={t('procurement:request.emptyBody')}
        onRowClick={(r) => navigate(`/procurement/requests/${r.id}`)}
        columns={[
          col('title', t('procurement:field.title'), (r) => <span className="font-medium">{r.title}</span>, { mobile: 'title' }),
          col('code', t('procurement:field.code'), (r) => r.code, { mobile: 'subtitle' }),
          col('by', t('procurement:field.requestedBy'), (r) => r.requestedBy.name),
          col('neededBy', t('procurement:field.neededBy'), (r) => (r.neededBy ? formatDate(r.neededBy) : '—'), { kind: 'date' }),
          col('estimate', t('procurement:field.estimate'), (r) => (r.estimate === null ? '—' : formatMoney(r.estimate)), { kind: 'money' }),
          col('status', t('procurement:field.status'), (r) => <StatusChip tone={REQUEST_TONE[r.status]}>{t(`procurement:status.${r.status}`)}</StatusChip>, { kind: 'status' }),
        ]}
      />
      <Drawer open={adding} onOpenChange={setAdding} size="lg" title={t('procurement:request.new')}>
        <RequisitionForm
          onCancel={() => setAdding(false)}
          onSubmit={async (body) => {
            const made = await create.mutateAsync(body);
            toast({ tone: 'success', title: t('common:record.saved') });
            navigate(`/procurement/requests/${made.id}`);
          }}
        />
      </Drawer>
    </div>
  );
}
