import { useMemo } from 'react';

import { useListQueryParams } from '../../../shared/hooks/useListQueryParams.js';
import type { UseListQueryParamsResult } from '../../../shared/hooks/useListQueryParams.js';
import { isIsoDate } from '../../../shared/lib/dates.js';

const SORT_KEYS = ['name', 'quantity', 'value'] as const;
const FILTER_KEYS = ['asOf', 'godownId', 'low', 'over', 'groupId', 'categoryId', 'view'] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type StockView = 'items' | 'godown';

export interface StockFilters {
  list: UseListQueryParamsResult;
  /** A real calendar date from the URL, else `undefined` (the server reads "today"). */
  asOf: string | undefined;
  godownId: string | undefined;
  lowOnly: boolean;
  overOnly: boolean;
  groupId: string | undefined;
  categoryId: string | undefined;
  view: StockView;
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
      overOnly: filters.over === '1',
      groupId: filters.groupId && UUID.test(filters.groupId) ? filters.groupId : undefined,
      categoryId: filters.categoryId && UUID.test(filters.categoryId) ? filters.categoryId : undefined,
      view: filters.view === 'godown' ? 'godown' : 'items',
      setView: (value) => setFilter('view', value === 'godown' ? 'godown' : null),
    }),
    [list, filters.asOf, filters.godownId, filters.low, filters.over, filters.groupId, filters.categoryId, filters.view, setFilter],
  );
}
