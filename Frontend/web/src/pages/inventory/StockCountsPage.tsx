import { stockCountBody, stockCountFill, stockCountStatus } from '@books/shared';
import type { StockCountStatus, StockCountView } from '@books/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useGodownOptions } from '../../entities/godown/index.js';
import { itemGroupOptions, useItemGroups } from '../../entities/item-group/index.js';
import { useInventorySummary } from '../../entities/stock/index.js';
import { createStockCount, listStockCounts } from '../../shared/api/stockCounts.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useInventoryTranslation } from '../../shared/i18n/index.js';
import { blankToNull } from '../../shared/lib/blank-to-null.js';
import { formatDate, todayIso } from '../../shared/lib/dates.js';
import { Button, Can, FormDialog, RecordTable, StatusChip, col } from '../../shared/ui/index.js';

export const COUNT_TONE = { open: 'warning', done: 'success', discarded: 'neutral' } as const satisfies Record<StockCountStatus, string>;

function NewCount({ onClose }: { onClose: () => void }) {
  const { t } = useInventoryTranslation();
  const navigate = useNavigate();
  const create = useModuleMutation(createStockCount);
  const multiGodown = useInventorySummary().data?.multiGodown === true;
  const godowns = useGodownOptions();
  const groups = useItemGroups();
  const groupOptions = itemGroupOptions(groups, 'group');
  const categoryOptions = itemGroupOptions(groups, 'category');
  return (
    <FormDialog
      title={t('inventory:counts.new')}
      description={t('inventory:counts.newBody')}
      schema={stockCountBody}
      initialValues={{ date: todayIso(), godownId: '', fill: 'all' as string, groupId: '', categoryId: '', note: '' }}
      toBody={blankToNull}
      submitLabel={t('inventory:counts.start')}
      onClose={onClose}
      onSubmit={async (body) => {
        const made = await create.mutateAsync(body);
        navigate(`/inventory/counts/${made.id}`);
      }}
      fields={[
        { name: 'date', type: 'date', label: t('inventory:counts.date'), hint: t('inventory:counts.dateHint'), required: true, validation: { max: todayIso() } },
        {
          name: 'godownId',
          type: 'select',
          label: t('inventory:counts.store'),
          show: () => multiGodown,
          options: [{ value: '', label: t('inventory:counts.mainStore') }, ...(godowns.data?.data ?? []).map((g) => ({ value: g.id, label: g.name }))],
        },
        { name: 'fill', type: 'radio', label: t('inventory:counts.fill.label'), options: stockCountFill.options.map((value) => ({ value, label: t(`inventory:counts.fill.${value}`) })) },
        { name: 'groupId', type: 'select', label: t('inventory:stock.group'), show: (v) => v.fill !== 'empty' && groupOptions.length > 0, options: [{ value: '', label: t('inventory:stock.allGroups') }, ...groupOptions] },
        { name: 'categoryId', type: 'select', label: t('inventory:stock.category'), show: (v) => v.fill !== 'empty' && categoryOptions.length > 0, options: [{ value: '', label: t('inventory:stock.allCategories') }, ...categoryOptions] },
        { name: 'note', type: 'text', label: t('inventory:counts.note'), validation: { maxLength: 500 } },
      ]}
    />
  );
}

/** `/inventory/counts`: every counting sheet, open and finished (T-6607). */
export function StockCountsPage() {
  const { t } = useInventoryTranslation();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: ['state'] });
  const params = { page: list.page, pageSize: list.pageSize, search: list.search || undefined, status: stockCountStatus.safeParse(list.filters.state).data };
  const query = useModuleQuery(['inventory', 'counts', params], (signal) => listStockCounts(params, signal));
  const start = (
    <Can permission="inventory.create">
      <Button onClick={() => setCreating(true)}>
        <Plus aria-hidden="true" className="h-4 w-4" />
        {t('inventory:counts.new')}
      </Button>
    </Can>
  );
  return (
    <>
      <RecordTable<StockCountView>
        tableId="inventory.counts"
        query={query}
        list={list}
        what={t('inventory:nav.counts')}
        searchPlaceholder={t('inventory:counts.search')}
        filterFields={[
          {
            type: 'select',
            name: 'state',
            label: t('inventory:batches.col.status'),
            placeholder: t('inventory:counts.anyStatus'),
            options: stockCountStatus.options.map((value) => ({ value, label: t(`inventory:counts.status.${value}`) })),
          },
        ]}
        toolbarEnd={start}
        emptyTitle={t('inventory:counts.emptyTitle')}
        emptyBody={t('inventory:counts.emptyBody')}
        onRowClick={(r) => navigate(`/inventory/counts/${r.id}`)}
        columns={[
          col('date', t('inventory:counts.date'), (r) => <span className="font-medium">{formatDate(r.date)}</span>, { mobile: 'title' }),
          col('store', t('inventory:counts.store'), (r) => r.godown.name, { mobile: 'subtitle' }),
          col('counted', t('inventory:counts.counted'), (r) => t('inventory:counts.progress', { counted: r.counted, items: r.items })),
          col('by', t('inventory:counts.by'), (r) => r.createdBy),
          col('note', t('inventory:counts.note'), (r) => r.note ?? '—'),
          col('status', t('inventory:batches.col.status'), (r) => <StatusChip tone={COUNT_TONE[r.status]}>{t(`inventory:counts.status.${r.status}`)}</StatusChip>, { kind: 'status' }),
        ]}
      />
      {creating ? <NewCount onClose={() => setCreating(false)} /> : null}
    </>
  );
}
