import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

export interface ListSort {
  key: string;
  dir: 'asc' | 'desc';
}

export type MasterStatusFilter = 'all' | 'active' | 'inactive';

export interface UseListQueryParamsOptions {
  /** Param names for this resource's extra filters (e.g. `['type']`, `['groupId']`). */
  filterKeys?: readonly string[];
  /** Server-accepted sort keys for this resource — a URL value outside this list is dropped instead of sent, so an illegal sort never reaches the API and never 400s. */
  allowedSortKeys: readonly string[];
  defaultStatus?: MasterStatusFilter;
  defaultPageSize?: number;
  /** Debounce delay for the search box, ms (T-0311: 300ms). */
  searchDebounceMs?: number;
}

export interface UseListQueryParamsResult {
  page: number;
  pageSize: number;
  /** The committed (debounced, trimmed) search term — what actually reaches the API/query key. */
  search: string;
  /** The raw, un-debounced value — bind this to `SearchInput` so typing feels instant while the URL/request stay debounced. */
  searchInput: string;
  sort: ListSort | null;
  status: MasterStatusFilter;
  filters: Record<string, string | undefined>;
  /** Something narrows the list: a search, a status or any filter. */
  isFiltered: boolean;
  setSearchInput: (value: string) => void;
  setSort: (sort: ListSort | null) => void;
  setStatus: (status: MasterStatusFilter) => void;
  setFilter: (key: string, value: string | null) => void;
  /** Several filters in one step. Two `setFilter` calls in a row would lose the first. */
  setFilters: (values: Record<string, string | null>) => void;
  setPage: (page: number) => void;
  setPageSize: (pageSize: number) => void;
  /** Clears search, status, sort and every filter, and returns to page 1 — wired to the "no results" empty state's Clear filters action. */
  clearFilters: () => void;
}

function parseSort(raw: string | null, allowedSortKeys: readonly string[]): ListSort | null {
  if (!raw) {
    return null;
  }
  const match = /^([a-zA-Z0-9_.]+):(asc|desc)$/.exec(raw);
  if (!match) {
    return null;
  }
  const [, key, dir] = match;
  if (!key || !allowedSortKeys.includes(key)) {
    return null;
  }
  return { key, dir: dir as 'asc' | 'desc' };
}

function parsePositiveInt(raw: string | null, fallback: number): number {
  if (!raw) {
    return fallback;
  }
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= 1 ? n : fallback;
}

/**
 * URL-is-the-state for a masters list screen (T-0311 WP-E1): reads and
 * writes `page`, `pageSize`, `search`, `sort` (`field:dir`), `status` and
 * any per-resource filters through `useSearchParams`, so reloading or
 * sharing the URL restores the exact view and the back/forward buttons
 * work. Search is debounced and trimmed before it reaches the URL; an empty
 * value is omitted rather than written as `search=`.
 */
export function useListQueryParams(options: UseListQueryParamsOptions): UseListQueryParamsResult {
  const {
    filterKeys = [],
    allowedSortKeys,
    defaultStatus = 'all',
    defaultPageSize = 50,
    searchDebounceMs = 300,
  } = options;
  const [searchParams, setSearchParams] = useSearchParams();

  const committedSearch = searchParams.get('search')?.trim() ?? '';
  const [searchInput, setSearchInputState] = useState(committedSearch);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Keeps the local input in sync when the URL changes from outside typing
  // (back/forward navigation, or a "Clear filters" action).
  useEffect(() => {
    setSearchInputState(committedSearch);
  }, [committedSearch]);

  useEffect(
    () => () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
    },
    [],
  );

  const commitParams = useCallback(
    (mutate: (params: URLSearchParams) => void, resetPage: boolean) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        mutate(next);
        if (resetPage) {
          next.delete('page');
        }
        return next;
      });
    },
    [setSearchParams],
  );

  const setSearchInput = useCallback(
    (value: string) => {
      setSearchInputState(value);
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
      debounceRef.current = setTimeout(() => {
        const trimmed = value.trim();
        commitParams((params) => {
          if (trimmed) {
            params.set('search', trimmed);
          } else {
            params.delete('search');
          }
        }, true);
      }, searchDebounceMs);
    },
    [commitParams, searchDebounceMs],
  );

  const setSort = useCallback(
    (sort: ListSort | null) => {
      commitParams((params) => {
        if (sort) {
          params.set('sort', `${sort.key}:${sort.dir}`);
        } else {
          params.delete('sort');
        }
      }, false);
    },
    [commitParams],
  );

  const setStatus = useCallback(
    (status: MasterStatusFilter) => {
      commitParams((params) => {
        if (status === defaultStatus) {
          params.delete('status');
        } else {
          params.set('status', status);
        }
      }, true);
    },
    [commitParams, defaultStatus],
  );

  const setFilters = useCallback(
    (values: Record<string, string | null>) => {
      commitParams((params) => {
        for (const [key, value] of Object.entries(values)) {
          if (value) params.set(key, value);
          else params.delete(key);
        }
      }, true);
    },
    [commitParams],
  );
  const setFilter = useCallback((key: string, value: string | null) => setFilters({ [key]: value }), [setFilters]);

  const setPage = useCallback(
    (page: number) => {
      commitParams((params) => {
        if (page <= 1) {
          params.delete('page');
        } else {
          params.set('page', String(page));
        }
      }, false);
    },
    [commitParams],
  );

  const setPageSize = useCallback(
    (pageSize: number) => {
      commitParams((params) => {
        params.set('pageSize', String(pageSize));
        params.delete('page');
      }, false);
    },
    [commitParams],
  );

  const clearFilters = useCallback(() => {
    commitParams((params) => {
      params.delete('search');
      params.delete('status');
      params.delete('sort');
      for (const key of filterKeys) {
        params.delete(key);
      }
    }, true);
  }, [commitParams, filterKeys]);

  const page = parsePositiveInt(searchParams.get('page'), 1);
  const pageSize = parsePositiveInt(searchParams.get('pageSize'), defaultPageSize);
  const status = (searchParams.get('status') as MasterStatusFilter | null) ?? defaultStatus;
  const sort = parseSort(searchParams.get('sort'), allowedSortKeys);

  const filterKeysSignature = filterKeys.join(',');
  // Derive a stable key array from the signature so callers can pass a fresh
  // array literal each render without invalidating this memo's identity.
  const stableFilterKeys = useMemo(() => filterKeysSignature.split(','), [filterKeysSignature]);
  const filters = useMemo(() => {
    const result: Record<string, string | undefined> = {};
    for (const key of stableFilterKeys) {
      if (key === '') continue;
      result[key] = searchParams.get(key) ?? undefined;
    }
    return result;
  }, [searchParams, stableFilterKeys]);

  return {
    page,
    pageSize,
    search: committedSearch,
    searchInput,
    sort,
    status,
    filters,
    isFiltered: committedSearch !== '' || status !== defaultStatus || Object.values(filters).some(Boolean),
    setSearchInput,
    setSort,
    setStatus,
    setFilter,
    setFilters,
    setPage,
    setPageSize,
    clearFilters,
  };
}
