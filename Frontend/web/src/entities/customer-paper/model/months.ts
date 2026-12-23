import type { MarkMonthBody, PracticeMonthListQuery } from '@books/shared';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';

import { paperKeys, useInvalidatePapers } from './queries.js';
import { getFirmMonthList, getMonths, getWhatsApp, listFirmMonths, markMonth } from '../../../shared/api/customerPortal.js';

export const MONTHS_PATH = '/papers/months';
export const PRACTICE_MONTHS_PATH = '/practice/papers/months';

export function useMonths(companyId: string) {
  return useQuery({ queryKey: paperKeys.months(companyId), queryFn: ({ signal }) => getMonths(companyId, signal), enabled: companyId !== '', staleTime: 0 });
}

export function useMarkMonth(companyId: string) {
  const invalidate = useInvalidatePapers();
  return useMutation({ mutationFn: (body: MarkMonthBody) => markMonth(companyId, body), onSettled: () => invalidate() });
}

export function useFirmMonths(firmId: string, query: Partial<PracticeMonthListQuery> & Pick<PracticeMonthListQuery, 'period'>) {
  return useQuery({ queryKey: paperKeys.firmMonths(firmId, query), queryFn: ({ signal }) => listFirmMonths(firmId, query, signal), placeholderData: keepPreviousData, staleTime: 0 });
}

export function useFirmMonthList(firmId: string) {
  return useQuery({ queryKey: paperKeys.firmMonthList(firmId), queryFn: ({ signal }) => getFirmMonthList(firmId, signal), staleTime: 0 });
}

/** The number hardly ever changes, so it is asked for once a visit. */
export function useWhatsApp(from: { companyId: string } | { firmId: string }) {
  const id = 'firmId' in from ? from.firmId : from.companyId;
  return useQuery({ queryKey: paperKeys.whatsapp(id), queryFn: ({ signal }) => getWhatsApp(from, signal), enabled: id !== '', staleTime: Infinity });
}
