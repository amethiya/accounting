import { smallSupplierBody } from '@books/shared';
import type { EnterpriseSize, SmallSupplierListQuery, SmallSupplierView } from '@books/shared';
import { useState } from 'react';

import { listSmallSuppliers, saveSmallSupplier } from '../../shared/api/small-suppliers.js';
import type { UseListQueryParamsResult } from '../../shared/hooks/useListQueryParams.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useSmallSuppliersTranslation } from '../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../shared/lib/dates.js';
import { Button, Can, Drawer, FilterBar, RecordForm, RecordTable, SegmentedControl, StatusChip, col, toast } from '../../shared/ui/index.js';

const SIZES: EnterpriseSize[] = ['micro', 'small', 'medium', 'none'];
const isCovered = (size: unknown): boolean => size === 'micro' || size === 'small';

/** What the supplier's certificate says. The trader and agreed-days questions matter only for a micro or small business. */
function SupplierForm({ supplier, onDone }: { supplier: SmallSupplierView; onDone: () => void }) {
  const { t } = useSmallSuppliersTranslation();
  const save = useModuleMutation((body: Parameters<typeof saveSmallSupplier>[1]) => saveSmallSupplier(supplier.id, body));
  return (
    <RecordForm
      columns={1}
      schema={smallSupplierBody}
      initial={{
        size: (supplier.size ?? 'micro') as string,
        udyamNumber: supplier.udyamNumber ?? '',
        isTrader: supplier.isTrader,
        agreedDays: supplier.agreedDays === null ? '' : String(supplier.agreedDays),
        checkedOn: supplier.checkedOn ?? todayIso(),
        version: supplier.version,
      }}
      onCancel={onDone}
      onSubmit={async (body) => {
        await save.mutateAsync(body);
        toast({ tone: 'success', title: t('common:record.saved') });
        onDone();
      }}
      fields={[
        {
          name: 'size',
          label: t('smallSuppliers:field.size'),
          kind: 'select',
          required: true,
          options: SIZES.map((v) => ({
            value: v,
            label: t(`smallSuppliers:size.${v}`),
          })),
        },
        {
          name: 'udyamNumber',
          label: t('smallSuppliers:field.udyamNumber'),
          kind: 'text',
          maxLength: 30,
          hint: t('smallSuppliers:hint.udyamNumber'),
          show: (v) => isCovered(v.size),
          required: true,
        },
        {
          name: 'isTrader',
          label: t('smallSuppliers:field.isTrader'),
          kind: 'checkbox',
          hint: t('smallSuppliers:hint.isTrader'),
          show: (v) => isCovered(v.size),
        },
        {
          name: 'agreedDays',
          label: t('smallSuppliers:field.agreedDays'),
          kind: 'integer',
          maxLength: 3,
          hint: t('smallSuppliers:hint.agreedDays'),
          show: (v) => isCovered(v.size) && v.isTrader !== true,
        },
        {
          name: 'checkedOn',
          label: t('smallSuppliers:field.checkedOn'),
          kind: 'date',
        },
      ]}
    />
  );
}

/** Every supplier and whether they are a micro or small business. */
export function SuppliersView({ list }: { list: UseListQueryParamsResult }) {
  const { t } = useSmallSuppliersTranslation();
  const show = (list.filters.show ?? 'all') as SmallSupplierListQuery['show'];
  const [editing, setEditing] = useState<SmallSupplierView | null>(null);
  const params = {
    page: list.page,
    pageSize: list.pageSize,
    search: list.search || undefined,
    show,
  };
  const query = useModuleQuery(['small-suppliers', 'suppliers', params], (signal) => listSmallSuppliers(params, signal));

  return (
    <>
      <FilterBar
        search={{
          value: list.searchInput,
          onChange: list.setSearchInput,
          placeholder: t('smallSuppliers:suppliers.search'),
        }}
      >
        <SegmentedControl
          aria-label={t('smallSuppliers:show.label')}
          options={(['all', 'covered', 'not_asked'] as const).map((v) => ({
            value: v,
            label: t(`smallSuppliers:suppliersShow.${v}`),
          }))}
          value={show}
          onValueChange={(v) => list.setFilter('show', v === 'all' ? null : v)}
        />
      </FilterBar>
      <RecordTable<SmallSupplierView>
        tableId="small-suppliers.suppliers"
        query={query}
        list={list}
        what={t('smallSuppliers:suppliers.what')}
        emptyTitle={t('smallSuppliers:suppliers.emptyTitle')}
        columns={[
          col('name', t('smallSuppliers:field.supplier'), (r) => <span className="font-medium">{r.name}</span>, { mobile: 'title' }),
          col(
            'size',
            t('smallSuppliers:field.size'),
            (r) => <StatusChip tone={r.size === null ? 'warning' : isCovered(r.size) ? 'info' : 'neutral'}>{t(`smallSuppliers:size.${r.size ?? 'unknown'}`)}</StatusChip>,
            { kind: 'status', mobile: 'subtitle' },
          ),
          col('udyam', t('smallSuppliers:field.udyamNumber'), (r) => r.udyamNumber ?? '—'),
          col('days', t('smallSuppliers:field.daysAllowed'), (r) =>
            r.daysAllowed !== null ? t('smallSuppliers:days', { count: r.daysAllowed }) : r.size === null ? '—' : t('smallSuppliers:notCovered'),
          ),
          col('checked', t('smallSuppliers:field.checkedOn'), (r) => (r.checkedOn ? formatDate(r.checkedOn) : '—'), { kind: 'date' }),
          col('action', t('smallSuppliers:field.action'), (r) => (
            <Can permission="purchase.edit">
              <Button size="sm" variant="secondary" onClick={() => setEditing(r)}>
                {t('smallSuppliers:suppliers.edit')}
              </Button>
            </Can>
          )),
        ]}
      />
      <Drawer open={editing !== null} onOpenChange={(o) => (o ? undefined : setEditing(null))} title={t('smallSuppliers:suppliers.editTitle')} description={editing?.name}>
        {editing ? <SupplierForm supplier={editing} onDone={() => setEditing(null)} /> : null}
      </Drawer>
    </>
  );
}
