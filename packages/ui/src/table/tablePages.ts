import type { PaginationProps } from './Pagination.js';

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
