import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';

import { listFirmMembers } from '../../../shared/api/practice.js';

const MEMBER_PAGE_SIZE = 25;

/** Server-searched, paged members of the firm (`GET /ca-firms/:id/members`), "Load more" style. */
export function useFirmMembers(firmId: string, search: string, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: ['practice', 'members', firmId, search],
    queryFn: ({ pageParam, signal }) =>
      listFirmMembers(firmId, { page: pageParam, pageSize: MEMBER_PAGE_SIZE, sort: 'fullName:asc', ...(search ? { search } : {}) }, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    enabled,
    placeholderData: keepPreviousData,
  });
}
