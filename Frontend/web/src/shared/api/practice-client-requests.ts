import { practiceClientRequestClientsResponse, practiceClientRequestListResponse, practiceClientRequestSummaryView } from '@books/shared';
import type {
  ClientRequestKind,
  ClientRequestStatus,
  PracticeClientRequestClientsResponse,
  PracticeClientRequestListResponse,
  PracticeClientRequestSummaryView,
} from '@books/shared';
import type { z } from 'zod';

import { apiFetch } from './client.js';
import type { ActingContext } from '../model/session.store.js';

/**
 * The practice's cross-client request reads (T-1803 #1-#3, consumed by T-1813). Every call names its firm explicitly
 * (`X-Scope: ca_firm:<id>`), like the review queue, so a request never leaks into whatever context the store holds
 * when it is sent. Acting on a request uses `client-requests.ts` with that client's company id. Checked against the
 * shared schemas in dev builds only.
 */

const CONTRACT_CHECK_ENABLED = import.meta.env.DEV;

function checked<S extends z.ZodTypeAny>(schema: S, raw: unknown, what: string): z.infer<S> {
  if (CONTRACT_CHECK_ENABLED) {
    const result = schema.safeParse(raw);
    if (!result.success) {
      throw new Error(`shared/api/practice-client-requests.ts: ${what} did not match the shared schema: ${result.error.message}`);
    }
  }
  return raw as z.infer<S>;
}

const firmActing = (firmId: string): ActingContext => ({ kind: 'scope', scopeType: 'ca_firm', scopeId: firmId });

export interface PracticeRequestListParams {
  status?: readonly ClientRequestStatus[] | undefined;
  kind?: readonly ClientRequestKind[] | undefined;
  waitingOn?: 'client' | 'practice' | undefined;
  companyId?: string | undefined;
  overdue?: boolean | undefined;
  search?: string | undefined;
  sort?: string | undefined;
  page?: number | undefined;
  pageSize?: number | undefined;
}

/** `GET /practice/client-requests`: open requests across the clients the caller can reach. */
export async function listPracticeClientRequests(firmId: string, params: PracticeRequestListParams, signal?: AbortSignal): Promise<PracticeClientRequestListResponse> {
  const qs = new URLSearchParams();
  for (const status of params.status ?? []) qs.append('status[]', status);
  for (const kind of params.kind ?? []) qs.append('kind[]', kind);
  if (params.waitingOn) qs.set('waitingOn', params.waitingOn);
  if (params.companyId) qs.set('companyId', params.companyId);
  if (params.overdue) qs.set('overdue', 'true');
  if (params.search) qs.set('search', params.search);
  if (params.sort) qs.set('sort', params.sort);
  if (params.page) qs.set('page', String(params.page));
  if (params.pageSize) qs.set('pageSize', String(params.pageSize));
  const suffix = qs.toString();
  const raw = await apiFetch<unknown>(`/practice/client-requests${suffix ? `?${suffix}` : ''}`, { acting: firmActing(firmId), signal });
  return checked(practiceClientRequestListResponse, raw, 'GET /practice/client-requests');
}

/** `GET /practice/client-requests/summary`: answered by clients, waiting on clients, overdue, resolved in 7 days. */
export async function getPracticeClientRequestSummary(firmId: string, signal?: AbortSignal): Promise<PracticeClientRequestSummaryView> {
  const raw = await apiFetch<unknown>('/practice/client-requests/summary', { acting: firmActing(firmId), signal });
  return checked(practiceClientRequestSummaryView, raw, 'GET /practice/client-requests/summary');
}

/** `GET /practice/client-requests/clients`: reachable clients with at least one open request. */
export async function listPracticeClientRequestClients(firmId: string, signal?: AbortSignal): Promise<PracticeClientRequestClientsResponse> {
  const raw = await apiFetch<unknown>('/practice/client-requests/clients', { acting: firmActing(firmId), signal });
  return checked(practiceClientRequestClientsResponse, raw, 'GET /practice/client-requests/clients');
}

/** Every key starts `['practice', 'client-requests', <firm id>]`: `QueryProvider` drops the `practice` family on a context switch. */
export const practiceClientRequestKeys = {
  all: ['practice', 'client-requests'] as const,
  firm: (firmId: string) => ['practice', 'client-requests', firmId] as const,
  list: (firmId: string, params: Omit<PracticeRequestListParams, 'page' | 'pageSize'>) => ['practice', 'client-requests', firmId, 'list', params] as const,
  summary: (firmId: string) => ['practice', 'client-requests', firmId, 'summary'] as const,
  clients: (firmId: string) => ['practice', 'client-requests', firmId, 'clients'] as const,
};
