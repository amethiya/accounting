import type { AdminUsageQuery } from '@books/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { getAdminHome, getFirm, getUsage, listAllUsers, listBusinesses, listFirms } from '../../shared/api/index.js';
import type { BusinessFilters, FirmFilters, UserFilters } from '../../shared/api/index.js';

const KEY = ['customers'] as const;
const keepPage = <T>(previous: T | undefined) => previous;

export const useAdminHome = (enabled: boolean) => useQuery({ queryKey: [...KEY, 'home'], queryFn: ({ signal }) => getAdminHome(signal), enabled, retry: false });
export const useFirms = (filters: FirmFilters, enabled: boolean) =>
  useQuery({ queryKey: [...KEY, 'firms', filters], queryFn: ({ signal }) => listFirms(filters, signal), enabled, retry: false, placeholderData: keepPage });
export const useFirm = (id: string, enabled: boolean) => useQuery({ queryKey: [...KEY, 'firm', id], queryFn: ({ signal }) => getFirm(id, signal), enabled, retry: false });
export const useBusinesses = (filters: BusinessFilters, enabled: boolean) =>
  useQuery({ queryKey: [...KEY, 'businesses', filters], queryFn: ({ signal }) => listBusinesses(filters, signal), enabled, retry: false, placeholderData: keepPage });
export const useAllUsers = (filters: UserFilters, enabled: boolean) =>
  useQuery({ queryKey: [...KEY, 'users', filters], queryFn: ({ signal }) => listAllUsers(filters, signal), enabled, retry: false, placeholderData: keepPage });
export const useUsage = (query: AdminUsageQuery, enabled: boolean) =>
  useQuery({ queryKey: [...KEY, 'usage', query], queryFn: ({ signal }) => getUsage(query, signal), enabled, retry: false, placeholderData: keepPage });

/** After any change to a firm or a person: lists, counts and the home page hang together. */
export function useInvalidateCustomers(): () => Promise<void> {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: KEY });
}
