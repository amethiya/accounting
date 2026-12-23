import type { PracticeClientSummaryQuery, PracticeStatementUploadsQuery } from '@books/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { getPracticeBankAccounts, getPracticeClientSummary, getPracticeStatementUploads } from '../../../shared/api/practice.js';
import { isUploadInFlight } from '../../statement-upload/index.js';

export const PRACTICE_OVERVIEW_PATH = '/practice/overview';
export const PRACTICE_STATEMENTS_PATH = '/practice/statements';

export const practiceClientKeys = {
  summary: (firmId: string, query: Partial<PracticeClientSummaryQuery>) => ['practice', firmId, 'clients', 'summary', query] as const,
  bankAccounts: (firmId: string) => ['practice', firmId, 'clients', 'bank-accounts'] as const,
  uploads: (firmId: string) => ['practice', firmId, 'clients', 'statement-uploads'] as const,
};

/** Every client the caller may see with the state of all their work (T-2621). */
export function usePracticeClientSummary(firmId: string, query: Partial<PracticeClientSummaryQuery>) {
  return useQuery({
    queryKey: practiceClientKeys.summary(firmId, query),
    queryFn: ({ signal }) => getPracticeClientSummary(firmId, query, signal),
    placeholderData: keepPreviousData,
  });
}

/** The clients whose statements the caller may upload, with their bank accounts (T-2622). */
export function usePracticeBankAccounts(firmId: string) {
  return useQuery({ queryKey: practiceClientKeys.bankAccounts(firmId), queryFn: ({ signal }) => getPracticeBankAccounts(firmId, signal) });
}

/** One request covers every client, so a slower beat than the one-company list is enough. */
const UPLOADS_POLL_MS = 5000;

/** Statement files across clients. Refetches only while one on the page is still being read. */
export function usePracticeStatementUploads(firmId: string, query: Partial<PracticeStatementUploadsQuery>) {
  return useQuery({
    queryKey: [...practiceClientKeys.uploads(firmId), query],
    queryFn: ({ signal }) => getPracticeStatementUploads(firmId, query, signal),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => (q.state.data?.data.some((upload) => isUploadInFlight(upload.status)) ? UPLOADS_POLL_MS : false),
  });
}
