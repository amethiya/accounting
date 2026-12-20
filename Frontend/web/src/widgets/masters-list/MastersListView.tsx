import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import type { ReactNode } from 'react';

import type { ListSort, MasterStatusFilter } from '../../shared/hooks/useListQueryParams.js';
import { enumLabel, useMastersTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Button, CanAny, DataTable, EmptyState, FilterBar, PageHeader, Pagination, SegmentedControl } from '../../shared/ui/index.js';

const DEFAULT_CREATE_PERMISSIONS: readonly string[] = ['masters.create'];

export interface MastersListViewProps<T> {
  columns: ColumnDef<T, unknown>[];
  /** Stored column choices id, `masters.<kind>` (T-4014 D3); turns on the Columns menu. */
  tableId: string;
  rows: T[];
  getRowId: (row: T) => string;
  loading: boolean;
  error: unknown;
  onRetry: () => void;

  sort: ListSort | null;
  onSortChange: (sort: ListSort | null) => void;

  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;

  searchInput: string;
  onSearchChange: (value: string) => void;
  committedSearch: string;

  status: MasterStatusFilter;
  onStatusChange: (status: MasterStatusFilter) => void;

  /** Resource-specific filter controls (a `Select`/`Combobox`), rendered after the status control. */
  filters?: ReactNode;
  hasActiveFilters: boolean;
  onClearFilters: () => void;

  onRowClick: (row: T) => void;

  /** Page title and one-line description, already translated (T-4014 D1) — each master owns its header. */
  title: string;
  description: string;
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
 * The generic masters list screen (T-0311 WP-E1): toolbar (search, status
 * filter, resource filters, a permission-gated New button), a `DataTable`
 * and `Pagination`. Every resource page (`pages/masters/*Page.tsx`)
 * configures this once with its columns and `useListQueryParams` wiring —
 * WP-E2's five remaining resources reuse it unchanged.
 */
export function MastersListView<T>({
  columns,
  tableId,
  rows,
  getRowId,
  loading,
  error,
  onRetry,
  sort,
  onSortChange,
  page,
  pageSize,
  total,
  totalPages,
  onPageChange,
  onPageSizeChange,
  searchInput,
  onSearchChange,
  committedSearch,
  status,
  onStatusChange,
  filters,
  hasActiveFilters,
  onClearFilters,
  onRowClick,
  title,
  description,
  newLabel,
  onNew,
  createPermissions = DEFAULT_CREATE_PERMISSIONS,
  emptyTitle,
  searchPlaceholder,
  resourceLabelPlural,
}: MastersListViewProps<T>) {
  const { t } = useMastersTranslation();
  const header = (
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
  );
  if (error) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <MastersErrorState error={error} onRetry={onRetry} resourceLabelPlural={resourceLabelPlural} />
      </div>
    );
  }

  const statusOptions = [
    { value: 'all', label: t('masters:common.filter.all') },
    { value: 'active', label: enumLabel(t, 'masterStatusValue', 'active') },
    { value: 'inactive', label: enumLabel(t, 'masterStatusValue', 'inactive') },
  ];
  const isNoResults = !loading && rows.length === 0 && hasActiveFilters;

  return (
    <div className="flex flex-col gap-6">
      {header}
      <FilterBar
        search={{ value: searchInput, onChange: onSearchChange, placeholder: searchPlaceholder }}
        chips={[
          ...(committedSearch !== ''
            ? [{ key: 'search', label: `“${committedSearch}”`, onRemove: () => onSearchChange('') }]
            : []),
          ...(status !== 'all'
            ? [{ key: 'status', label: enumLabel(t, 'masterStatusValue', status), onRemove: () => onStatusChange('all') }]
            : []),
        ]}
        {...(hasActiveFilters ? { onClearAll: onClearFilters } : {})}
        resultCount={loading ? undefined : t('masters:common.list.resultCount', { count: total, what: resourceLabelPlural })}
      >
        <SegmentedControl
          aria-label={t('masters:common.filter.status.label')}
          options={statusOptions}
          value={status}
          onValueChange={(v) => onStatusChange(v as MasterStatusFilter)}
        />
        {filters}
      </FilterBar>

      <DataTable
        columns={columns}
        tableId={tableId}
        columnChooser
        data={rows}
        loading={loading}
        sort={sort}
        onSortChange={onSortChange}
        onRowClick={onRowClick}
        getRowId={getRowId}
        emptyState={
          isNoResults ? (
            <EmptyState
              title={t('masters:common.list.noResults.title', { search: committedSearch })}
              description={t('masters:common.list.noResults.body')}
              action={
                <Button variant="secondary" onClick={onClearFilters}>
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

      {rows.length > 0 || loading ? (
        <Pagination
          page={page}
          pageSize={pageSize}
          total={total}
          totalPages={totalPages}
          onPageChange={onPageChange}
          onPageSizeChange={onPageSizeChange}
        />
      ) : null}
    </div>
  );
}
