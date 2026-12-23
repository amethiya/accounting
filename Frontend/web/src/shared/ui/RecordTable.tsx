import type { Paginated } from '@books/shared';
import { DataTable, EmptyState, Pagination } from '@books/ui';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import type { ReactNode } from 'react';

import { ApiErrorState } from './ApiErrorState.js';
import type { UseListQueryParamsResult } from '../hooks/useListQueryParams.js';

export interface RecordTableProps<T> {
  tableId: string;
  columns: ColumnDef<T, unknown>[];
  /** What the list is called in an error message. */
  what: string;
  emptyTitle: string;
  emptyBody?: string | undefined;
  emptyAction?: ReactNode;
  onRowClick?: ((row: T) => void) | undefined;
  getRowId?: ((row: T) => string) | undefined;
}

/** A server-paged list with its loading, empty and failed states. */
export function RecordTable<T extends { id: string }>({
  query,
  list,
  ...props
}: RecordTableProps<T> & { query: UseQueryResult<Paginated<T>>; list: Pick<UseListQueryParamsResult, 'page' | 'pageSize' | 'setPage' | 'setPageSize'> }) {
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={props.what} />;
  const rows = query.data?.data ?? [];
  return (
    <div className="flex flex-col gap-4">
      <PlainTable {...props} rows={rows} loading={query.isLoading} />
      {rows.length > 0 ? (
        <Pagination
          page={query.data?.page ?? list.page}
          pageSize={query.data?.pageSize ?? list.pageSize}
          total={query.data?.total ?? 0}
          totalPages={query.data?.totalPages ?? 1}
          onPageChange={list.setPage}
          onPageSizeChange={list.setPageSize}
        />
      ) : null}
    </div>
  );
}

/** A short, unpaged table (schedule lines, report rows). */
export function PlainTable<T>({
  tableId,
  columns,
  rows,
  loading,
  emptyTitle,
  emptyBody,
  emptyAction,
  onRowClick,
  getRowId,
  totals,
}: Omit<RecordTableProps<T>, 'what'> & { rows: T[]; loading?: boolean; totals?: { label: ReactNode; cells: Partial<Record<string, ReactNode>> } | undefined }) {
  return (
    <DataTable<T>
      tableId={tableId}
      columns={columns}
      data={rows}
      loading={loading ?? false}
      sort={null}
      onSortChange={() => undefined}
      getRowId={getRowId ?? ((row) => (row as { id: string }).id)}
      {...(onRowClick ? { onRowClick } : {})}
      {...(totals ? { totals } : {})}
      emptyState={<EmptyState title={emptyTitle} {...(emptyBody ? { description: emptyBody } : {})} {...(emptyAction ? { action: emptyAction } : {})} />}
    />
  );
}
