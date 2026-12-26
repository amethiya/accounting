import type { Paginated } from '@books/shared';
import { DataTable, EmptyState, tablePages } from '@books/ui';
import type { DataTableProps, FilterFields } from '@books/ui';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { ApiErrorState } from './ApiErrorState.js';
import type { UseListQueryParamsResult } from '../hooks/useListQueryParams.js';

export interface PlainTableProps<T> extends Pick<DataTableProps<T>, 'columns' | 'loading' | 'error' | 'search' | 'filters' | 'pagination' | 'toolbarStart' | 'toolbarEnd' | 'selection' | 'notice'> {
  tableId: string;
  rows: T[];
  emptyTitle: string;
  emptyBody?: string | undefined;
  emptyAction?: ReactNode;
  onRowClick?: ((row: T) => void) | undefined;
  getRowId?: ((row: T) => string) | undefined;
  totals?: DataTableProps<T>['totals'] | undefined;
}

/** A short table that comes in one piece (schedule lines, report rows). */
export function PlainTable<T>({ rows, emptyTitle, emptyBody, emptyAction, onRowClick, getRowId, totals, ...table }: PlainTableProps<T>) {
  return (
    <DataTable<T>
      {...table}
      data={rows}
      getRowId={getRowId ?? ((row) => (row as { id: string }).id)}
      {...(onRowClick ? { onRowClick } : {})}
      {...(totals ? { totals } : {})}
      emptyState={
        <EmptyState title={emptyTitle} {...(emptyBody ? { description: emptyBody } : {})} {...(emptyAction ? { action: emptyAction } : {})} />
      }
    />
  );
}

export interface RecordTableProps<T> extends Omit<PlainTableProps<T>, 'rows' | 'loading' | 'error' | 'totals' | 'search' | 'filters' | 'pagination'> {
  query: UseQueryResult<Paginated<T>>;
  /** From `useListQueryParams`: the page, the search and the filters, all kept in the address. */
  list: UseListQueryParamsResult;
  /** What the list is called in an error message. */
  what: string;
  /** Turns the search box on, and says what can be searched. */
  searchPlaceholder?: string | undefined;
  /** Turns the Filters button on. Name each field in the `filterKeys` of `useListQueryParams`. */
  filterFields?: FilterFields | undefined;
}

/** A list that the server searches, filters and pages, with its loading, empty and failed states. */
export function RecordTable<T>({ query, list, what, searchPlaceholder, filterFields, ...table }: RecordTableProps<T>) {
  return (
    <PlainTable<T>
      {...table}
      rows={query.data?.data ?? []}
      loading={query.isLoading}
      error={query.isError ? <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={what} /> : undefined}
      search={searchPlaceholder ? { value: list.searchInput, onChange: list.setSearchInput, placeholder: searchPlaceholder } : undefined}
      filters={filterFields ? { fields: filterFields, values: list.filters, onApply: list.setFilters } : undefined}
      pagination={tablePages(query.data, list)}
    />
  );
}
