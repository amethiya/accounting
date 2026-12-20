import { auditDetailResponse, auditFacetsResponse, auditListResponse } from '@books/shared';
import type {
  AuditDetailResponse,
  AuditExportRequest,
  AuditFacetsQuery,
  AuditFacetsResponse,
  AuditListQuery,
  AuditListResponse,
} from '@books/shared';
import type { z } from 'zod';

import { apiFetch } from './client.js';
import type { BlobDownload } from './client.js';
import { i18n } from '../i18n/instance.js';

/**
 * Audit log reads and export (T-4701, T-4702). Reads are parsed with the shared schemas in dev builds only
 * (the `users.ts` convention). The export answers with a file. Values arrive as text from the server: nothing
 * here parses or formats money.
 */

const CONTRACT_CHECK_ENABLED = import.meta.env.DEV;

function checked<S extends z.ZodTypeAny>(schema: S, raw: unknown, what: string): z.infer<S> {
  if (CONTRACT_CHECK_ENABLED) {
    const result = schema.safeParse(raw);
    if (!result.success) throw new Error(`shared/api/audit.ts: ${what} did not match the shared schema: ${result.error.message}`);
  }
  return raw as z.infer<S>;
}

function withQuery(path: string, query: object): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

export const auditKeys = {
  all: ['audit'] as const,
  list: (companyKey: string, query: Partial<AuditListQuery>) => ['audit', 'list', companyKey, query] as const,
  history: (companyKey: string, entityType: string, entityId: string) => ['audit', 'history', companyKey, entityType, entityId] as const,
  detail: (companyKey: string, id: string) => ['audit', 'detail', companyKey, id] as const,
  facets: (companyKey: string, query: AuditFacetsQuery) => ['audit', 'facets', companyKey, query] as const,
};

export async function listAudit(query: Partial<AuditListQuery>, signal?: AbortSignal): Promise<AuditListResponse> {
  const raw = await apiFetch<unknown>(withQuery('/audit', query), { signal });
  return checked(auditListResponse, raw, 'GET /audit');
}

export async function getAuditEntry(id: string, signal?: AbortSignal): Promise<AuditDetailResponse> {
  const raw = await apiFetch<unknown>(`/audit/${encodeURIComponent(id)}`, { signal });
  return checked(auditDetailResponse, raw, 'GET /audit/:id');
}

export async function getAuditFacets(query: AuditFacetsQuery, signal?: AbortSignal): Promise<AuditFacetsResponse> {
  const raw = await apiFetch<unknown>(withQuery('/audit/facets', query), { signal });
  return checked(auditFacetsResponse, raw, 'GET /audit/facets');
}

/** `confirmed: true` is only ever sent from the export dialog's Download button (HANDOFF 9.4). */
export function exportAudit(body: Omit<AuditExportRequest, 'confirmed'>): Promise<BlobDownload> {
  const lng = i18n.language;
  return apiFetch<BlobDownload>('/audit/export', {
    method: 'POST',
    body: { ...body, confirmed: true },
    responseType: 'blob',
    headers: { 'Accept-Language': !lng || lng === 'pseudo' ? 'en' : lng },
  });
}
