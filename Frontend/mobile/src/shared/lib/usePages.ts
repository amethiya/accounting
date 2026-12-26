import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';

interface Page {
  data: unknown[];
  page: number;
  totalPages: number;
}

/** A list the server gives page by page. */
export function usePages<P extends Page>(queryKey: readonly unknown[], load: (page: number, signal: AbortSignal) => Promise<P>, enabled = true) {
  const list = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam, signal }) => load(pageParam, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    placeholderData: keepPreviousData,
    enabled,
  });
  return { list, first: list.data?.pages[0], rows: (list.data?.pages.flatMap((p) => p.data) ?? []) as P['data'][number][] };
}
