import { useMemo, useState } from 'react';

import type { FilterFields, FilterValues } from './filterFields.js';
import type { TablePaginationConfig } from './Pagination.js';
import type { SortState } from './sorting.js';
import type { TableFilterConfig, TableSearchConfig } from './TableToolbar.js';

export interface LocalTableOptions<T> {
  /** Turns the search box on: the text of a row to look in. */
  searchText?: (row: T) => string;
  searchPlaceholder?: string;
  /** Turns the Filters button on. */
  filterFields?: FilterFields;
  /** Whether a row passes the filters in use. */
  matches?: (row: T, values: FilterValues) => boolean;
  /** How to compare two rows, by the `sortKey` of a column. */
  compare?: Record<string, (a: T, b: T) => number>;
  /** Default 25. `false` shows every row on one page. */
  pageSize?: number | false;
}

export interface LocalTable<T> {
  data: T[];
  search?: TableSearchConfig;
  filters?: TableFilterConfig;
  pagination?: TablePaginationConfig;
  sort: SortState | null;
  onSortChange: (sort: SortState | null) => void;
}

/**
 * Search, filters, sorting and pages for a list that is already in the browser in full:
 * `<DataTable {...useLocalTable(rows, { searchText: (r) => r.name })} columns={columns} getRowId={...} />`.
 * A list that can grow must be paged by the server instead.
 */
export function useLocalTable<T>(rows: readonly T[], options: LocalTableOptions<T>): LocalTable<T> {
  const { searchText, searchPlaceholder, filterFields, matches, compare, pageSize: firstSize = 25 } = options;
  const [search, setSearch] = useState('');
  const [values, setValues] = useState<FilterValues>({});
  const [sort, setSort] = useState<SortState | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(firstSize || 25);

  const needle = search.trim().toLowerCase();
  const found = useMemo(() => {
    const kept = rows.filter((row) => (!needle || !searchText || searchText(row).toLowerCase().includes(needle)) && (!matches || matches(row, values)));
    const order = sort ? compare?.[sort.key] : undefined;
    if (!order) return kept;
    return kept.sort((a, b) => (sort?.dir === 'desc' ? order(b, a) : order(a, b)));
    // The callbacks are usually written in place and new on every render; the rows and the choices decide.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, needle, values, sort]);

  const totalPages = Math.max(1, Math.ceil(found.length / pageSize));
  // Fewer rows after a search or a delete can leave the page number past the end.
  const current = Math.min(page, totalPages);

  return {
    data: firstSize === false ? found : found.slice((current - 1) * pageSize, current * pageSize),
    ...(searchText
      ? {
          search: {
            value: search,
            placeholder: searchPlaceholder,
            onChange: (value: string) => {
              setSearch(value);
              setPage(1);
            },
          },
        }
      : {}),
    ...(filterFields
      ? {
          filters: {
            fields: filterFields,
            values,
            onApply: (next: Record<string, string | null>) => {
              setValues((now) => ({ ...now, ...Object.fromEntries(Object.entries(next).map(([name, value]) => [name, value ?? undefined])) }));
              setPage(1);
            },
          },
        }
      : {}),
    ...(firstSize === false
      ? {}
      : {
          pagination: {
            page: current,
            pageSize,
            total: found.length,
            totalPages,
            onPageChange: setPage,
            onPageSizeChange: (size: number) => {
              setPageSize(size);
              setPage(1);
            },
          },
        }),
    sort,
    onSortChange: setSort,
  };
}
