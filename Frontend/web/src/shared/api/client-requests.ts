import {
  clientHomeView,
  clientRequestCountsView,
  clientRequestDetailView,
  clientRequestListResponse,
  clientRequestSummaryView,
} from '@books/shared';
import type {
  ClientHomeView,
  ClientRequestCountsView,
  CreateClientRequestBody,
  ClientRequestDetailView,
  ClientRequestKind,
  ClientRequestListResponse,
  ClientRequestSide,
  ClientRequestStatus,
  ClientRequestSummaryView,
  ReplyClientRequestBody,
  TransitionClientRequestBody,
  UpdateClientRequestBody,
} from '@books/shared';
import type { z } from 'zod';

import { apiFetch, apiFetchBlob } from './client.js';
import type { BlobDownload } from './client.js';

/**
 * Typed calls for client requests (T-1801 #1-#9, T-1802 #1-#4). The active company travels as `X-Company-Id` from the
 * session; a screen that works inside a client without switching (T-1813) passes that client's id as `companyId`,
 * which sends `X-Company-Id` and never `X-Scope`. The id always comes from a row the user opened, never typed in.
 * Checked against the shared schemas in dev builds only (the `review.ts` convention).
 */

const forCompany = (companyId: string | undefined): { companyId?: string } => (companyId ? { companyId } : {});

const CONTRACT_CHECK_ENABLED = import.meta.env.DEV;

function checked<S extends z.ZodTypeAny>(schema: S, raw: unknown, what: string): z.infer<S> {
  if (CONTRACT_CHECK_ENABLED) {
    const result = schema.safeParse(raw);
    if (!result.success) {
      throw new Error(`shared/api/client-requests.ts: ${what} did not match the shared schema: ${result.error.message}`);
    }
  }
  return raw as z.infer<S>;
}

export interface ClientRequestListParams {
  status?: readonly ClientRequestStatus[] | undefined;
  kind?: readonly ClientRequestKind[] | undefined;
  waitingOn?: ClientRequestSide | 'me' | undefined;
  overdue?: boolean | undefined;
  search?: string | undefined;
  sort?: string | undefined;
  page?: number | undefined;
  pageSize?: number | undefined;
}

/** `GET /client-requests`: offset-paged, shaped for the caller's side. */
export async function listClientRequests(params: ClientRequestListParams, signal?: AbortSignal, companyId?: string): Promise<ClientRequestListResponse> {
  const qs = new URLSearchParams();
  for (const status of params.status ?? []) qs.append('status[]', status);
  for (const kind of params.kind ?? []) qs.append('kind[]', kind);
  if (params.waitingOn) qs.set('waitingOn', params.waitingOn);
  if (params.overdue) qs.set('overdue', 'true');
  if (params.search) qs.set('search', params.search);
  if (params.sort) qs.set('sort', params.sort);
  if (params.page) qs.set('page', String(params.page));
  if (params.pageSize) qs.set('pageSize', String(params.pageSize));
  const suffix = qs.toString();
  const raw = await apiFetch<unknown>(`/client-requests${suffix ? `?${suffix}` : ''}`, { signal, ...forCompany(companyId) });
  return checked(clientRequestListResponse, raw, 'GET /client-requests');
}

/** `GET /client-requests/counts`: what waits for the caller, for the other side, overdue, and resolved in 30 days. */
export async function getClientRequestCounts(signal?: AbortSignal, companyId?: string): Promise<ClientRequestCountsView> {
  const raw = await apiFetch<unknown>('/client-requests/counts', { signal, ...forCompany(companyId) });
  return checked(clientRequestCountsView, raw, 'GET /client-requests/counts');
}

export async function getClientRequest(id: string, signal?: AbortSignal, companyId?: string): Promise<ClientRequestDetailView> {
  const raw = await apiFetch<unknown>(`/client-requests/${encodeURIComponent(id)}`, { signal, ...forCompany(companyId) });
  return checked(clientRequestDetailView, raw, 'GET /client-requests/:id');
}

/** `POST /client-requests` (T-1801 #4): raises a request; 201 with the new request's detail. */
export async function createClientRequest(body: CreateClientRequestBody, companyId?: string): Promise<ClientRequestDetailView> {
  const raw = await apiFetch<unknown>('/client-requests', { method: 'POST', body, ...forCompany(companyId) });
  return checked(clientRequestDetailView, raw, 'POST /client-requests');
}

/** `GET /client-portal/home` (T-1804): read here only for `context` (side, company name, managing firm). */
export async function getClientHome(signal?: AbortSignal, companyId?: string): Promise<ClientHomeView> {
  const raw = await apiFetch<unknown>('/client-portal/home', { signal, ...forCompany(companyId) });
  return checked(clientHomeView, raw, 'GET /client-portal/home');
}

export async function updateClientRequest(id: string, body: UpdateClientRequestBody, companyId?: string): Promise<ClientRequestSummaryView> {
  const raw = await apiFetch<unknown>(`/client-requests/${encodeURIComponent(id)}`, { method: 'PUT', body, ...forCompany(companyId) });
  return checked(clientRequestSummaryView, raw, 'PUT /client-requests/:id');
}

/** `POST .../messages`: a text-only reply (or internal note). */
export async function postClientRequestMessage(id: string, body: ReplyClientRequestBody, companyId?: string): Promise<ClientRequestDetailView> {
  const raw = await apiFetch<unknown>(`/client-requests/${encodeURIComponent(id)}/messages`, { method: 'POST', body, ...forCompany(companyId) });
  return checked(clientRequestDetailView, raw, 'POST /client-requests/:id/messages');
}

/** `POST .../files`: one message with 1 to 5 files. The text fields go first (the server reads them before the files). */
export async function postClientRequestFiles(
  id: string,
  input: { body: string; visibility: 'shared' | 'internal'; files: readonly File[] },
  companyId?: string,
): Promise<ClientRequestDetailView> {
  const form = new FormData();
  if (input.body.trim() !== '') form.append('body', input.body.trim());
  form.append('visibility', input.visibility);
  for (const file of input.files) form.append('file', file, file.name);
  const raw = await apiFetch<unknown>(`/client-requests/${encodeURIComponent(id)}/files`, { method: 'POST', body: form, ...forCompany(companyId) });
  return checked(clientRequestDetailView, raw, 'POST /client-requests/:id/files');
}

export type ClientRequestTransition = 'resolve' | 'cancel' | 'reopen';

export async function transitionClientRequest(
  id: string,
  action: ClientRequestTransition,
  body: TransitionClientRequestBody,
  companyId?: string,
): Promise<ClientRequestDetailView> {
  const raw = await apiFetch<unknown>(`/client-requests/${encodeURIComponent(id)}/${action}`, { method: 'POST', body, ...forCompany(companyId) });
  return checked(clientRequestDetailView, raw, `POST /client-requests/:id/${action}`);
}

/** `GET .../files/:fileId/content`: the bytes, through the auth headers a plain link cannot send. */
export function fetchClientRequestFile(
  id: string,
  fileId: string,
  options: { inline?: boolean; signal?: AbortSignal; companyId?: string } = {},
): Promise<BlobDownload> {
  return apiFetchBlob(
    `/client-requests/${encodeURIComponent(id)}/files/${encodeURIComponent(fileId)}/content`,
    options.inline ? { inline: '1' } : {},
    options.signal,
    options.companyId,
  );
}

export async function removeClientRequestFile(id: string, fileId: string, companyId?: string): Promise<void> {
  await apiFetch<unknown>(`/client-requests/${encodeURIComponent(id)}/files/${encodeURIComponent(fileId)}`, { method: 'DELETE', ...forCompany(companyId) });
}

/**
 * Every key starts `['client-requests', <company key>]`: `QueryProvider` drops stale families on a context switch,
 * and two companies never share an entry.
 */
export const clientRequestKeys = {
  all: ['client-requests'] as const,
  company: (companyKey: string) => ['client-requests', companyKey] as const,
  list: (companyKey: string, params: Omit<ClientRequestListParams, 'page' | 'pageSize'>) => ['client-requests', companyKey, 'list', params] as const,
  context: (companyKey: string) => ['client-requests', companyKey, 'context'] as const,
  counts: (companyKey: string) => ['client-requests', companyKey, 'counts'] as const,
  detail: (companyKey: string, id: string) => ['client-requests', companyKey, 'detail', id] as const,
};
