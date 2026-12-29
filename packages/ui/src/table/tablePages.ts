import type { PaginationProps, TablePaginationConfig } from './Pagination.js';

/** The page figures a server sends along with a list. */
export type PageFigures = Pick<PaginationProps, 'page' | 'pageSize' | 'total' | 'totalPages'>;

/** Where the page keeps which rows it asked for. */
export interface PageState {
  page: number;
  pageSize: number;
  setPage: (page: number) => void;
  setPageSize: (pageSize: number) => void;
}

/** The `pagination` setting for pages that come from the server: its figures, or those asked for until it answers. */
export function tablePages(result: PageFigures | undefined, asked: PageState): PaginationProps {
  return {
    page: result?.page ?? asked.page,
    pageSize: result?.pageSize ?? asked.pageSize,
    total: result?.total ?? 0,
    totalPages: result?.totalPages ?? 1,
    onPageChange: asked.setPage,
    onPageSizeChange: asked.setPageSize,
  };
}

/** False for a table without pages, with its pages switched off, or with nothing in it. */
export function hasPages(pagination: TablePaginationConfig | undefined): pagination is TablePaginationConfig {
  return pagination !== undefined && pagination.enabled !== false && pagination.total > 0;
}

/** The page numbers to offer: the first, the last and those around the open one, with `null` where some are left out. */
export function pageNumbers(page: number, lastPage: number): Array<number | null> {
  const near = Array.from({ length: lastPage }, (_, i) => i + 1).filter((n) => n === 1 || n === lastPage || Math.abs(n - page) <= 1);
  return near.flatMap((n, i) => {
    const before = near[i - 1] ?? 0;
    if (n - before === 1) return [n];
    // One page left out takes as much room as its number.
    return n - before === 2 ? [n - 1, n] : [null, n];
  });
}
