import type { Paginated } from '@books/shared';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';

import type { MasterStatusFilter, UseListQueryParamsResult } from '../../shared/hooks/useListQueryParams.js';
import { enumLabel, useMastersTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Button, CanAny, DataTable, EmptyState, PageHeader, SegmentedControl, tablePages } from '../../shared/ui/index.js';
import type { FilterField } from '../../shared/ui/index.js';

const DEFAULT_CREATE_PERMISSIONS: readonly string[] = ['masters.create'];

export interface MastersListViewProps<T> {
  columns: ColumnDef<T, unknown>[];
  /** Stored column choices id, `masters.<kind>` (T-4014 D3); turns on the Columns menu. */
  tableId: string;
  rows: T[];
  getRowId: (row: T) => string;
  /** The request behind `rows`: its state and page figures. */
  list: Pick<UseQueryResult<Paginated<unknown>>, 'data' | 'isLoading' | 'error' | 'refetch'>;
  /** Search, status, sort, filters and page, from the address bar. */
  params: UseListQueryParamsResult;
  /** This resource's own filters, behind the Filters button. */
  filterFields?: FilterField[];

  onRowClick: (row: T) => void;

  /** Page title and one-line description, already translated (T-4014 D1) — each master owns its header. */
  title: string;
  description: string;
  /** The section frame around the page already draws the title and the New button (Items inside Inventory). */
  framed?: boolean;
  newLabel: string;
  onNew: () => void;
  /** Holding any one of these shows the New button. Default `masters.create`; Items under Inventory also accepts `inventory.create` (T-1207 D7). */
  createPermissions?: readonly string[];

  emptyTitle: string;
  /** Already translated, e.g. "Search customers…". */
  searchPlaceholder: string;
  /** Lowercase plural, already translated, e.g. "customers" — the "what" in "Couldn't load customers". */
  resourceLabelPlural: string;
}

/** The page-level state for a failed read (missing company, no access, or a retryable failure). */
export function MastersErrorState({
  error,
  onRetry,
  resourceLabelPlural,
}: {
  error: unknown;
  onRetry: () => void;
  resourceLabelPlural: string;
}) {
  return <ApiErrorState error={error} onRetry={onRetry} what={resourceLabelPlural} />;
}

/**
 * The list screen every master shares (customers, items, ledgers…): title, New button and the table with search,
 * status switch, filters and pages. A page passes its columns, its request and `useListQueryParams`.
 */
export function MastersListView<T>({
  columns,
  tableId,
  rows,
  getRowId,
  list,
  params,
  filterFields,
  onRowClick,
  title,
  description,
  framed = false,
  newLabel,
  onNew,
  createPermissions = DEFAULT_CREATE_PERMISSIONS,
  emptyTitle,
  searchPlaceholder,
  resourceLabelPlural,
}: MastersListViewProps<T>) {
  const { t } = useMastersTranslation();
  const statusOptions = [
    { value: 'all', label: t('masters:common.filter.all') },
    { value: 'active', label: enumLabel(t, 'masterStatusValue', 'active') },
    { value: 'inactive', label: enumLabel(t, 'masterStatusValue', 'inactive') },
  ];

  return (
    <div className="flex flex-col gap-6">
      {framed ? null : (
        <PageHeader
          title={title}
          description={description}
          primaryAction={
            <CanAny permissions={createPermissions}>
              <Button type="button" onClick={onNew} className="shrink-0">
                <Plus aria-hidden="true" className="h-4 w-4" />
                {newLabel}
              </Button>
            </CanAny>
          }
        />
      )}
      <DataTable
        columns={columns}
        tableId={tableId}
        columnChooser
        data={rows}
        loading={list.isLoading}
        error={
          list.error ? (
            <MastersErrorState error={list.error} onRetry={() => void list.refetch()} resourceLabelPlural={resourceLabelPlural} />
          ) : undefined
        }
        search={{ value: params.searchInput, onChange: params.setSearchInput, placeholder: searchPlaceholder }}
        filters={filterFields && { fields: filterFields, values: params.filters, onApply: params.setFilters }}
        toolbarStart={
          <SegmentedControl
            aria-label={t('masters:common.filter.status.label')}
            options={statusOptions}
            value={params.status}
            onValueChange={(v) => params.setStatus(v as MasterStatusFilter)}
          />
        }
        resultCount={list.data && t('masters:common.list.resultCount', { count: list.data.total, what: resourceLabelPlural })}
        sort={params.sort}
        onSortChange={params.setSort}
        pagination={tablePages(list.data, params)}
        onRowClick={onRowClick}
        getRowId={getRowId}
        emptyState={
          params.isFiltered ? (
            <EmptyState
              title={t('masters:common.list.noResults.title', { search: params.search })}
              description={t('masters:common.list.noResults.body')}
              action={
                <Button variant="secondary" onClick={params.clearFilters}>
                  {t('common:actions.clearFilters')}
                </Button>
              }
            />
          ) : (
            <EmptyState
              title={emptyTitle}
              action={
                <CanAny permissions={createPermissions}>
                  <Button onClick={onNew}>{newLabel}</Button>
                </CanAny>
              }
            />
          )
        }
      />
    </div>
  );
}
