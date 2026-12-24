import type { PortalUploadListQuery, PracticeUploadListQuery } from '@books/shared';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { getPapersSummary, listCustomerLogins, listFirmPapers, listPapers, listPortalCustomers } from '../../../shared/api/customerPortal.js';
import type { PortalCustomersParams } from '../../../shared/api/customerPortal.js';
import { useSessionStore } from '../../../shared/model/session.store.js';

/** One root, so a change made in the firm's inbox also refreshes the customer's own pages, and the other way round. */
const ROOT = 'customer-papers';
export const paperKeys = {
  all: [ROOT] as const,
  summary: (companyId: string) => [ROOT, 'company', companyId, 'summary'] as const,
  list: (companyId: string, query: object) => [ROOT, 'company', companyId, 'list', query] as const,
  firmPapers: (firmId: string, query: object | 'waiting') => [ROOT, 'firm', firmId, 'papers', query] as const,
  customers: (firmId: string, query: object) => [ROOT, 'firm', firmId, 'customers', query] as const,
  months: (companyId: string) => [ROOT, 'company', companyId, 'months'] as const,
  firmMonths: (firmId: string, query: object) => [ROOT, 'firm', firmId, 'months', query] as const,
  firmMonthList: (firmId: string) => [ROOT, 'firm', firmId, 'month-list'] as const,
  whatsapp: (from: string) => [ROOT, 'whatsapp', from] as const,
  logins: (firmId: string, companyId: string) => [ROOT, 'firm', firmId, 'logins', companyId] as const,
};

/** The company on screen, also for someone with one company, whose context the server works out. Empty outside a company. */
export function usePapersCompanyId(): string {
  return useSessionStore((state) => {
    const context = state.actingContext ?? state.resolvedContext;
    return context?.kind === 'company' ? context.companyId : '';
  });
}

export function usePapersSummary(enabled = true) {
  const companyId = usePapersCompanyId();
  return useQuery({
    queryKey: paperKeys.summary(companyId),
    queryFn: ({ signal }) => getPapersSummary(companyId, signal),
    enabled: enabled && companyId !== '',
  });
}

export function usePapers(query: Partial<PortalUploadListQuery>) {
  const companyId = usePapersCompanyId();
  return useQuery({
    queryKey: paperKeys.list(companyId, query),
    queryFn: ({ signal }) => listPapers(companyId, query, signal),
    enabled: companyId !== '',
    // Keep the rows while filtering, but never show one company's papers under another.
    placeholderData: (previous, q) => (q?.queryKey[2] === companyId ? previous : undefined),
    staleTime: 0,
  });
}

export function useFirmPapers(firmId: string, query: Partial<PracticeUploadListQuery>) {
  return useQuery({
    queryKey: paperKeys.firmPapers(firmId, query),
    queryFn: ({ signal }) => listFirmPapers(firmId, query, signal),
    placeholderData: keepPreviousData,
    staleTime: 0,
  });
}

const WAITING_POLL_MS = 60_000;

/** How many papers wait across all customers; 0 while unknown. */
export function useFirmPapersWaiting(firmId: string | null): number {
  const query = useQuery({
    queryKey: paperKeys.firmPapers(firmId ?? '', 'waiting'),
    queryFn: ({ signal }) => listFirmPapers(firmId ?? '', { pageSize: 1 }, signal),
    enabled: firmId !== null,
    refetchInterval: WAITING_POLL_MS,
  });
  return query.data?.counts.new ?? 0;
}

export function usePortalCustomers(firmId: string, query: PortalCustomersParams, enabled = true) {
  return useQuery({
    queryKey: paperKeys.customers(firmId, query),
    queryFn: ({ signal }) => listPortalCustomers(firmId, query, signal),
    placeholderData: keepPreviousData,
    staleTime: 0,
    enabled,
  });
}

export function useCustomerLogins(firmId: string, companyId: string | null) {
  return useQuery({
    queryKey: paperKeys.logins(firmId, companyId ?? ''),
    queryFn: ({ signal }) => listCustomerLogins(firmId, companyId ?? '', signal),
    enabled: companyId !== null,
    staleTime: 0,
  });
}

export function useInvalidatePapers() {
  const client = useQueryClient();
  return useCallback(() => client.invalidateQueries({ queryKey: paperKeys.all }), [client]);
}
