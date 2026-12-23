import { useCallback, useDeferredValue, useState } from 'react';
import type { ReactNode } from 'react';

import type { SortState, TablePaginationConfig, TableSearchConfig } from '../ui/index.js';

interface PageOf<T> {
  data: T[];
  total: number;
  totalPages: number;
}
interface ListQuery<T> {
  data: PageOf<T> | undefined;
  isLoading: boolean;
  isError: boolean;
}

/** Search, sort and page of one list the server pages. Anything that changes what is listed goes back to page one. */
export function useListControls(startSize = 25) {
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortState | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(startSize);
  const q = useDeferredValue(search.trim());
  const firstPage = useCallback(() => setPage(1), []);
  /** Wraps a setter, so that using it also goes back to page one. */
  const fromStart =
    <V,>(set: (value: V) => void) =>
    (value: V) => {
      set(value);
      setPage(1);
    };

  return {
    /** What to ask the server for. */
    params: { page, pageSize, search: q === '' ? undefined : q, sort: sort ? `${sort.key}:${sort.dir}` : undefined },
    firstPage,
    /** The settings a `DataTable` needs to show this list; `failed` takes the place of the rows when loading failed. */
    table: <T,>(query: ListQuery<T>, searchFor: string, failed: ReactNode) => ({
      data: query.data?.data ?? [],
      loading: query.isLoading,
      error: query.isError ? failed : undefined,
      search: { value: search, onChange: fromStart(setSearch), placeholder: searchFor } satisfies TableSearchConfig,
      sort,
      onSortChange: fromStart(setSort),
      pagination: {
        page,
        pageSize,
        total: query.data?.total ?? 0,
        totalPages: query.data?.totalPages ?? 1,
        onPageChange: setPage,
        onPageSizeChange: fromStart(setPageSize),
      } satisfies TablePaginationConfig,
    }),
  };
}
export type ListControls = ReturnType<typeof useListControls>;
