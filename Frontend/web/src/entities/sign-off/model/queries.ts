import type { PracticeSignOffListQuery, SignOffKind, SignOffListQuery } from '@books/shared';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { getSignOff, getSignOffChoices, listFirmSignOffs, listSignOffs, previewSignOff } from '../../../shared/api/signOffs.js';

export const SIGN_OFFS_PATH = '/sign-offs';
export const PRACTICE_SIGN_OFFS_PATH = '/practice/sign-offs';

/** One root: an answer given in one place refreshes every list. */
const ROOT = 'sign-offs';
const WAITING_POLL_MS = 60_000;

export function useSignOffs(companyId: string, query: Partial<SignOffListQuery>, enabled = true) {
  return useQuery({
    queryKey: [ROOT, 'company', companyId, 'list', query],
    queryFn: ({ signal }) => listSignOffs(companyId, query, signal),
    enabled: enabled && companyId !== '',
    // Keep the rows while filtering, but never show one company's figures under another.
    placeholderData: (previous, q) => (q?.queryKey[2] === companyId ? previous : undefined),
    staleTime: 0,
  });
}

/** How many wait for the customer's answer in the company on screen; 0 while unknown. */
export function useSignOffsWaiting(companyId: string, enabled: boolean): number {
  const query = useQuery({
    queryKey: [ROOT, 'company', companyId, 'waiting'],
    queryFn: ({ signal }) => listSignOffs(companyId, { status: 'waiting', pageSize: 1 }, signal),
    enabled: enabled && companyId !== '',
    refetchInterval: WAITING_POLL_MS,
  });
  return query.data?.counts.waiting ?? 0;
}

export function useFirmSignOffs(firmId: string, query: Partial<PracticeSignOffListQuery>) {
  return useQuery({ queryKey: [ROOT, 'firm', firmId, query], queryFn: ({ signal }) => listFirmSignOffs(firmId, query, signal), placeholderData: keepPreviousData, staleTime: 0 });
}

export function useSignOff(companyId: string, id: string) {
  return useQuery({ queryKey: [ROOT, 'company', companyId, 'one', id], queryFn: ({ signal }) => getSignOff(companyId, id, signal), enabled: companyId !== '' && id !== '', staleTime: 0 });
}

export function useSignOffChoices(companyId: string | null) {
  return useQuery({ queryKey: [ROOT, 'company', companyId, 'choices'], queryFn: ({ signal }) => getSignOffChoices(companyId ?? '', signal), enabled: companyId !== null, staleTime: 0 });
}

/** The figures as the books stand now, before they are sent. */
export function useSignOffPreview(companyId: string | null, subject: { kind: SignOffKind; period: string } | null) {
  return useQuery({
    queryKey: [ROOT, 'company', companyId, 'preview', subject],
    queryFn: ({ signal }) => previewSignOff(companyId ?? '', subject!, signal),
    enabled: companyId !== null && subject !== null,
    staleTime: 0,
    gcTime: 0,
  });
}

export function useInvalidateSignOffs() {
  const client = useQueryClient();
  return useCallback(() => client.invalidateQueries({ queryKey: [ROOT] }), [client]);
}
