import type { StatementPartyResponse } from '@books/shared';

import { useStatementPartyColumns } from '../../entities/statement-party/index.js';
import type { ListSort } from '../../shared/hooks/useListQueryParams.js';
import { useStatementTranslation } from '../../shared/i18n/index.js';
import { formatCount } from '../../shared/lib/format-count.js';
import {
  ApiErrorState,
  Button,
  DataTable,
  EmptyState,
  FilterBar,
  Pagination,
  Select,
} from '../../shared/ui/index.js';

const ANY = 'any';

export interface PartyListViewProps {
  rows: StatementPartyResponse[];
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
  hasUnassigned: string | undefined;
  hasAssigned: string | undefined;
  linked: string | undefined;
  onFilterChange: (key: 'hasUnassigned' | 'hasAssigned' | 'linked', value: string | null) => void;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
  onRowClick: (row: StatementPartyResponse) => void;
  /** Buttons for the toolbar's right edge (the Export button lands here in WP-E). */
  toolbarActions?: React.ReactNode;
}

/** The parties list (T-0411 WP-D): search, three filters, the table, pagination. */
export function PartyListView({
  rows,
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
  hasUnassigned,
  hasAssigned,
  linked,
  onFilterChange,
  hasActiveFilters,
  onClearFilters,
  onRowClick,
  toolbarActions,
}: PartyListViewProps) {
  const { t } = useStatementTranslation();
  const columns = useStatementPartyColumns();
  const unassignedOptions = [
    { value: ANY, label: t('statement:parties.filter.unassigned.any') },
    { value: 'true', label: t('statement:parties.filter.unassigned.some') },
  ];
  const assignedOptions = [
    { value: ANY, label: t('statement:parties.filter.assigned.any') },
    { value: 'true', label: t('statement:parties.filter.assigned.some') },
  ];
  const linkedOptions = [
    { value: ANY, label: t('statement:parties.filter.linked.any') },
    { value: 'true', label: t('statement:parties.filter.linked.yes') },
    { value: 'false', label: t('statement:parties.filter.linked.no') },
  ];

  if (error) {
    return <ApiErrorState error={error} onRetry={onRetry} what={t('statement:parties.what')} />;
  }

  return (
    <div className="flex flex-col gap-4">
      <FilterBar
        search={{
          value: searchInput,
          onChange: onSearchChange,
          placeholder: t('statement:parties.filter.search.placeholder'),
        }}
        chips={[
          ...(hasUnassigned ? [{ key: 'hasUnassigned', label: t('statement:parties.filter.unassigned.some'), onRemove: () => onFilterChange('hasUnassigned', null) }] : []),
          ...(hasAssigned ? [{ key: 'hasAssigned', label: t('statement:parties.filter.assigned.some'), onRemove: () => onFilterChange('hasAssigned', null) }] : []),
          ...(linked
            ? [{ key: 'linked', label: linked === 'true' ? t('statement:parties.filter.linked.yes') : t('statement:parties.filter.linked.no'), onRemove: () => onFilterChange('linked', null) }]
            : []),
        ]}
        onClearAll={onClearFilters}
        resultCount={t('statement:parties.resultCount', { count: total, n: formatCount(total) })}
        actions={toolbarActions}
      >
        <Select
          aria-label={t('statement:parties.filter.unassigned.label')}
          className="w-full md:w-48"
          options={unassignedOptions}
          value={hasUnassigned ?? ANY}
          onValueChange={(v) => onFilterChange('hasUnassigned', v === ANY ? null : v)}
        />
        <Select
          aria-label={t('statement:parties.filter.assigned.label')}
          className="w-full md:w-48"
          options={assignedOptions}
          value={hasAssigned ?? ANY}
          onValueChange={(v) => onFilterChange('hasAssigned', v === ANY ? null : v)}
        />
        <Select
          aria-label={t('statement:parties.filter.linked.label')}
          className="w-full md:w-48"
          options={linkedOptions}
          value={linked ?? ANY}
          onValueChange={(v) => onFilterChange('linked', v === ANY ? null : v)}
        />
      </FilterBar>

      <DataTable
        tableId="statement.parties"
        density="compact"
        columns={columns}
        data={rows}
        loading={loading}
        sort={sort}
        onSortChange={onSortChange}
        onRowClick={onRowClick}
        getRowId={(row) => row.id}
        emptyState={
          hasActiveFilters ? (
            <EmptyState
              title={t('statement:parties.empty.filtered')}
              action={
                <Button variant="secondary" onClick={onClearFilters}>
                  {t('common:actions.clearFilters')}
                </Button>
              }
            />
          ) : (
            <EmptyState title={t('statement:parties.empty.none')} />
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
