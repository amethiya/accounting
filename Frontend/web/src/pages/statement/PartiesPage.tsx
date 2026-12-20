import { useNavigate } from 'react-router-dom';

import { useStatementParties } from '../../entities/statement-party/index.js';
import { ExportStatementLedger } from '../../features/export-statement-ledger/index.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { PartyListView } from '../../widgets/statement-party-list/index.js';

const SORT_KEYS = ['name', 'unassignedCount', 'assignedCount'] as const;
const FILTER_KEYS = ['hasUnassigned', 'hasAssigned', 'linked'] as const;

function asBoolean(raw: string | undefined): boolean | undefined {
  return raw === 'true' ? true : raw === 'false' ? false : undefined;
}

/** `/statement/parties`: the statement-party register with counts and side totals. */
export function PartiesPage() {
  const navigate = useNavigate();
  const params = useListQueryParams({ allowedSortKeys: SORT_KEYS, filterKeys: FILTER_KEYS, defaultPageSize: 25 });
  const { hasUnassigned, hasAssigned, linked } = params.filters;

  const hasUnassignedValue = asBoolean(hasUnassigned);
  const hasAssignedValue = asBoolean(hasAssigned);
  const linkedValue = asBoolean(linked);
  const list = useStatementParties({
    page: params.page,
    pageSize: params.pageSize,
    ...(params.search ? { search: params.search } : {}),
    ...(params.sort ? { sort: `${params.sort.key}:${params.sort.dir}` } : {}),
    ...(hasUnassignedValue !== undefined ? { hasUnassigned: hasUnassignedValue } : {}),
    ...(hasAssignedValue !== undefined ? { hasAssigned: hasAssignedValue } : {}),
    ...(linkedValue !== undefined ? { linked: linkedValue } : {}),
  });

  return (
    <PartyListView
      rows={list.data?.data ?? []}
      loading={list.isLoading}
      error={list.error}
      onRetry={() => void list.refetch()}
      sort={params.sort}
      onSortChange={params.setSort}
      page={list.data?.page ?? params.page}
      pageSize={list.data?.pageSize ?? params.pageSize}
      total={list.data?.total ?? 0}
      totalPages={list.data?.totalPages ?? 1}
      onPageChange={params.setPage}
      onPageSizeChange={params.setPageSize}
      searchInput={params.searchInput}
      onSearchChange={params.setSearchInput}
      hasUnassigned={hasUnassigned}
      hasAssigned={hasAssigned}
      linked={linked}
      onFilterChange={params.setFilter}
      hasActiveFilters={params.search !== '' || Boolean(hasUnassigned || hasAssigned || linked)}
      onClearFilters={params.clearFilters}
      onRowClick={(row) => void navigate(`/statement/parties/${row.id}`)}
      toolbarActions={<ExportStatementLedger scope={{ kind: 'all', linked: linkedValue }} />}
    />
  );
}
