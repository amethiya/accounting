import { useMemo } from 'react';

import { useListQueryParams } from '../../../shared/hooks/useListQueryParams.js';
import type { UseListQueryParamsResult } from '../../../shared/hooks/useListQueryParams.js';
import { isIsoDate } from '../../../shared/lib/dates.js';

const SORT_KEYS = ['name', 'quantity', 'value'] as const;
const FILTER_KEYS = ['asOf', 'godownId', 'low', 'view'] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type StockView = 'items' | 'godown';

export interface StockFilters {
  list: UseListQueryParamsResult;
  /** A real calendar date from the URL, else `undefined` (the server reads "today"). */
  asOf: string | undefined;
  godownId: string | undefined;
  lowOnly: boolean;
  view: StockView;
  setAsOf: (value: string | undefined) => void;
  setGodownId: (value: string | undefined) => void;
  setLowOnly: (value: boolean) => void;
  setView: (value: StockView) => void;
}

/**
 * Stock summary filters live in the URL (`asOf`, `godownId`, `low`, `view`, plus search, sort and
 * paging from the shared list hook), so a reload or a shared link restores the exact view
 * (T-1207 D3). A value that is not a real date or a uuid is dropped instead of being sent.
 */
export function useStockFilters(): StockFilters {
  const list = useListQueryParams({ allowedSortKeys: SORT_KEYS, filterKeys: FILTER_KEYS, defaultPageSize: 50 });
  const { filters, setFilter } = list;

  return useMemo<StockFilters>(
    () => ({
      list,
      asOf: isIsoDate(filters.asOf) ? filters.asOf : undefined,
      godownId: filters.godownId && UUID.test(filters.godownId) ? filters.godownId : undefined,
      lowOnly: filters.low === '1',
      view: filters.view === 'godown' ? 'godown' : 'items',
      setAsOf: (value) => setFilter('asOf', value ?? null),
      setGodownId: (value) => setFilter('godownId', value ?? null),
      setLowOnly: (value) => setFilter('low', value ? '1' : null),
      setView: (value) => setFilter('view', value === 'godown' ? 'godown' : null),
    }),
    [list, filters.asOf, filters.godownId, filters.low, filters.view, setFilter],
  );
}
