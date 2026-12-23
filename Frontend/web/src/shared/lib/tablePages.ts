import type { Paginated } from '@books/shared';
import type { TablePaginationConfig } from '@books/ui';

import type { UseListQueryParamsResult } from '../hooks/useListQueryParams.js';

export type ListPaging = Pick<UseListQueryParamsResult, 'page' | 'pageSize' | 'setPage' | 'setPageSize'>;

/** The `pagination` setting of a table whose pages come from the server: the figures it answered with, or those asked for until it does. */
export function tablePages(result: Omit<Paginated<unknown>, 'data'> | undefined, list: ListPaging): TablePaginationConfig {
  return {
    page: result?.page ?? list.page,
    pageSize: result?.pageSize ?? list.pageSize,
    total: result?.total ?? 0,
    totalPages: result?.totalPages ?? 1,
    onPageChange: list.setPage,
    onPageSizeChange: list.setPageSize,
  };
}
