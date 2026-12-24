import type { AuditFacetsQuery, AuditListQuery } from '@books/shared';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { auditKeys, getAuditEntry, getAuditFacets, listAudit } from '../../../shared/api/audit.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';

export function useAuditList(query: Partial<AuditListQuery>) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: auditKeys.list(companyKey, query),
    queryFn: ({ signal }) => listAudit(query, signal),
    placeholderData: (previous) => previous,
  });
}

export function useAuditDetail(id: string | null) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: auditKeys.detail(companyKey, id ?? ''),
    queryFn: ({ signal }) => getAuditEntry(id ?? '', signal),
    enabled: id !== null,
  });
}

export function useAuditFacets(query: AuditFacetsQuery) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: auditKeys.facets(companyKey, query),
    queryFn: ({ signal }) => getAuditFacets(query, signal),
    staleTime: 60_000,
    placeholderData: (previous) => previous,
  });
}

const HISTORY_PAGE_SIZE = 50;

/** One record's changes, newest first, a page at a time (T-4712 D1). Off until `enabled` (the drawer is open). */
export function useAuditHistory(entityType: string, entityId: string, enabled: boolean) {
  const companyKey = useCompanyKey();
  return useInfiniteQuery({
    queryKey: auditKeys.history(companyKey, entityType, entityId),
    queryFn: ({ signal, pageParam }) => listAudit({ entityType, entityId, page: pageParam, pageSize: HISTORY_PAGE_SIZE }, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    enabled,
  });
}
