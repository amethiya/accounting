import { useCallback, useDeferredValue, useState } from 'react';

import type { CustomerPage } from '../../shared/api/index.js';
import type { SortState } from '../../shared/ui/index.js';

/** Search, sort and page of one list. Anything that changes what is listed goes back to page one. */
export function useListControls() {
  const [search, setSearchText] = useState('');
  const [sort, setSortState] = useState<SortState | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setSize] = useState(25);
  const q = useDeferredValue(search.trim());
  const firstPage = useCallback(() => setPage(1), []);
  const params: CustomerPage = { page, pageSize, search: q === '' ? undefined : q, sort: sort ? `${sort.key}:${sort.dir}` : undefined };
  return {
    params,
    search,
    sort,
    setPage,
    firstPage,
    setSearch: (value: string) => {
      setSearchText(value);
      firstPage();
    },
    setSort: (next: SortState | null) => {
      setSortState(next);
      firstPage();
    },
    setPageSize: (size: number) => {
      setSize(size);
      firstPage();
    },
  };
}
export type ListControls = ReturnType<typeof useListControls>;
