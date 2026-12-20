import {
  firmReviewSettingsView,
  queueClientsResponse,
  queueListResponse,
  queueSummaryView,
} from '@books/shared';
import type {
  FirmReviewSettingsView,
  QueueClientsResponse,
  QueueListResponse,
  QueueState,
  QueueSummaryView,
  UpdateFirmReviewSettingsBody,
} from '@books/shared';
import type { z } from 'zod';

import { apiFetch } from './client.js';
import type { ActingContext } from '../model/session.store.js';

/**
 * The practice review queue (T-1101 #1-#5), as consumed by T-1102. Every call names its firm
 * explicitly (`X-Scope: ca_firm:<id>`), so a request can never leak into whichever context the
 * store holds by the time it is sent. Checked against the shared schemas in dev builds only.
 */

const CONTRACT_CHECK_ENABLED = import.meta.env.DEV;

function checked<S extends z.ZodTypeAny>(schema: S, raw: unknown, what: string): z.infer<S> {
  if (CONTRACT_CHECK_ENABLED) {
    const result = schema.safeParse(raw);
    if (!result.success) {
      throw new Error(`shared/api/practiceReview.ts: ${what} did not match the shared schema: ${result.error.message}`);
    }
  }
  return raw as z.infer<S>;
}

const firmActing = (firmId: string): ActingContext => ({ kind: 'scope', scopeType: 'ca_firm', scopeId: firmId });

/** The filters both the list and the summary take. Money bounds are decimal strings and stay strings. */
export interface QueueFilters {
  companyId: string[];
  documentType: string[];
  dateFrom?: string | undefined;
  dateTo?: string | undefined;
  amountMin?: string | undefined;
  amountMax?: string | undefined;
  clean?: boolean | undefined;
  overSla?: boolean | undefined;
  search?: string | undefined;
}

export interface QueueListParams extends QueueFilters {
  state: QueueState;
  /** `field:asc|desc`. */
  sort?: string | undefined;
  cursor?: string | undefined;
  limit?: number | undefined;
}

/** Repeats a key for each list value (`companyId=a&companyId=b`) and skips empty values. */
function queryString(params: Record<string, string | number | boolean | readonly string[] | undefined>): string {
  const out = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '') continue;
    if (Array.isArray(value)) {
      for (const v of value as readonly string[]) out.append(key, v);
    } else {
      out.set(key, String(value));
    }
  }
  const qs = out.toString();
  return qs ? `?${qs}` : '';
}

function filterParams(f: QueueFilters) {
  return {
    companyId: f.companyId,
    documentType: f.documentType,
    dateFrom: f.dateFrom,
    dateTo: f.dateTo,
    amountMin: f.amountMin,
    amountMax: f.amountMax,
    clean: f.clean ? true : undefined,
    overSla: f.overSla ? true : undefined,
    search: f.search,
  };
}

export async function listReviewQueue(firmId: string, params: QueueListParams, signal?: AbortSignal): Promise<QueueListResponse> {
  const qs = queryString({ state: params.state, ...filterParams(params), sort: params.sort, cursor: params.cursor, limit: params.limit });
  const raw = await apiFetch<unknown>(`/practice/review-queue${qs}`, { acting: firmActing(firmId), signal });
  return checked(queueListResponse, raw, 'GET /practice/review-queue');
}

export async function getReviewQueueSummary(firmId: string, filters: QueueFilters, signal?: AbortSignal): Promise<QueueSummaryView> {
  const raw = await apiFetch<unknown>(`/practice/review-queue/summary${queryString(filterParams(filters))}`, {
    acting: firmActing(firmId),
    signal,
  });
  return checked(queueSummaryView, raw, 'GET /practice/review-queue/summary');
}

export async function listReviewQueueClients(
  firmId: string,
  params: { search?: string | undefined; cursor?: string | undefined; limit?: number | undefined },
  signal?: AbortSignal,
): Promise<QueueClientsResponse> {
  const raw = await apiFetch<unknown>(`/practice/review-queue/clients${queryString({ ...params, withPending: true })}`, {
    acting: firmActing(firmId),
    signal,
  });
  return checked(queueClientsResponse, raw, 'GET /practice/review-queue/clients');
}

export async function getFirmReviewSettings(firmId: string, signal?: AbortSignal): Promise<FirmReviewSettingsView> {
  const raw = await apiFetch<unknown>('/practice/review-settings', { acting: firmActing(firmId), signal });
  return checked(firmReviewSettingsView, raw, 'GET /practice/review-settings');
}

export async function updateFirmReviewSettings(firmId: string, body: UpdateFirmReviewSettingsBody): Promise<FirmReviewSettingsView> {
  const raw = await apiFetch<unknown>('/practice/review-settings', { method: 'PUT', body, acting: firmActing(firmId) });
  return checked(firmReviewSettingsView, raw, 'PUT /practice/review-settings');
}

/**
 * Every key starts `['practice', 'review', <firm id>]`: `QueryProvider` drops the `practice`
 * family on a context switch, and two firms never share an entry.
 */
export const practiceReviewKeys = {
  all: ['practice', 'review'] as const,
  firm: (firmId: string) => ['practice', 'review', firmId] as const,
  list: (firmId: string, params: Omit<QueueListParams, 'cursor' | 'limit'>) => ['practice', 'review', firmId, 'list', params] as const,
  listAll: (firmId: string) => ['practice', 'review', firmId, 'list'] as const,
  summary: (firmId: string, filters: QueueFilters) => ['practice', 'review', firmId, 'summary', filters] as const,
  summaryAll: (firmId: string) => ['practice', 'review', firmId, 'summary'] as const,
  clients: (firmId: string, search: string) => ['practice', 'review', firmId, 'clients', search] as const,
  settings: (firmId: string) => ['practice', 'review', firmId, 'settings'] as const,
};
