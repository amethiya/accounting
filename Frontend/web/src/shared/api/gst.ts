import {
  gstAnnualReturnView,
  GSTR1_PAGE_SIZE_MAX,
  gstDriftView,
  practiceGstAnnualResponse,
  practiceGstStatusResponse,
  gstRateClassificationsResponse,
  gstReturnListResponse,
  gstReturnPeriodView,
  gstVoucherDraftResponse,
  gstr3bView,
  gstReadinessView,
  gstRulesAsOfResponse,
  gstSettingsView,
  gstUnitMappingsResponse,
  gstUqcCodesResponse,
  gstr1SectionResponse,
  gstr1SummaryView,
  gst2bUploadListResponse,
  gst2bUploadView,
  itcCandidatesResponse,
  itcMatchListResponse,
  itcMatchRow,
  makeDraftBillsResponse,
  itcMatchSummaryView,
} from '@books/shared';
import type {
  GstAnnualReturnView,
  PracticeGstAnnualQuery,
  PracticeGstAnnualResponse,
  SaveGstAnnualReturnBody,
  PracticeGstStatusFilter,
  PracticeGstStatusResponse,
  CreateGstVoucherBody,
  GstDriftView,
  GstReturnListResponse,
  GstReturnPeriodView,
  GstVoucherDraftResponse,
  Gstr3bView,
  TransitionGstReturnBody,
  Gst2bUploadListResponse,
  Gst2bUploadView,
  ItcMatchListResponse,
  ItcMatchRow,
  ItcMatchStatus,
  ItcMatchSummaryView,
  MakeDraftBillsBody,
  MakeDraftBillsResponse,
  SetItcDecisionBody,
  GstReadinessView,
  GstRulesAsOfResponse,
  GstSettingsView,
  Gstr1SectionResponse,
  Gstr1SummaryView,
  SetRateClassificationsBody,
  SetUnitMappingsBody,
  UpdateGstSettingsBody,
} from '@books/shared';
import type { z } from 'zod';

import { apiFetch, apiFetchBlob } from './client.js';
import type { BlobDownload } from './client.js';
import type { ActingContext } from '../model/session.store.js';

/**
 * The company GST API (T-1901 #1-#8, T-1902 #1-#3), all under `/gst`. Parsed with `@books/shared` in dev builds only,
 * the `settings.ts` convention. The company is the session's active company (`X-Company-Id`), never typed in.
 * Later GST tickets (T-1912 and on) add their calls to this file.
 */

const CONTRACT_CHECK_ENABLED = import.meta.env.DEV;

function checked<S extends z.ZodTypeAny>(schema: S, raw: unknown, what: string): z.infer<S> {
  if (CONTRACT_CHECK_ENABLED) {
    const result = schema.safeParse(raw);
    if (!result.success) {
      throw new Error(`shared/api/gst.ts: ${what} did not match the shared schema: ${result.error.message}`);
    }
  }
  return raw as z.infer<S>;
}

type RateClassificationsView = z.infer<typeof gstRateClassificationsResponse>;
type UnitMappingsView = z.infer<typeof gstUnitMappingsResponse>;
type UqcCodesView = z.infer<typeof gstUqcCodesResponse>;
type ItcCandidatesResponse = z.infer<typeof itcCandidatesResponse>;

export async function getGstSettings(signal?: AbortSignal): Promise<GstSettingsView> {
  return checked(gstSettingsView, await apiFetch<unknown>('/gst/settings', { signal }), 'GET /gst/settings');
}

export async function putGstSettings(body: UpdateGstSettingsBody): Promise<GstSettingsView> {
  return checked(gstSettingsView, await apiFetch<unknown>('/gst/settings', { method: 'PUT', body }), 'PUT /gst/settings');
}

export async function getRateClassifications(signal?: AbortSignal): Promise<RateClassificationsView> {
  return checked(gstRateClassificationsResponse, await apiFetch<unknown>('/gst/rate-classifications', { signal }), 'GET /gst/rate-classifications');
}

export async function putRateClassifications(body: SetRateClassificationsBody): Promise<RateClassificationsView> {
  return checked(
    gstRateClassificationsResponse,
    await apiFetch<unknown>('/gst/rate-classifications', { method: 'PUT', body }),
    'PUT /gst/rate-classifications',
  );
}

export async function getUnitMappings(signal?: AbortSignal): Promise<UnitMappingsView> {
  return checked(gstUnitMappingsResponse, await apiFetch<unknown>('/gst/unit-mappings', { signal }), 'GET /gst/unit-mappings');
}

export async function putUnitMappings(body: SetUnitMappingsBody): Promise<UnitMappingsView> {
  return checked(gstUnitMappingsResponse, await apiFetch<unknown>('/gst/unit-mappings', { method: 'PUT', body }), 'PUT /gst/unit-mappings');
}

export async function getUqcCodes(signal?: AbortSignal): Promise<UqcCodesView> {
  return checked(gstUqcCodesResponse, await apiFetch<unknown>('/gst/uqc-codes', { signal }), 'GET /gst/uqc-codes');
}

export async function getGstRules(asOf?: string, signal?: AbortSignal): Promise<GstRulesAsOfResponse> {
  const qs = asOf ? `?asOf=${encodeURIComponent(asOf)}` : '';
  return checked(gstRulesAsOfResponse, await apiFetch<unknown>(`/gst/rules${qs}`, { signal }), 'GET /gst/rules');
}

export async function getGstReadiness(period: string, signal?: AbortSignal): Promise<GstReadinessView> {
  return checked(
    gstReadinessView,
    await apiFetch<unknown>(`/gst/readiness?period=${encodeURIComponent(period)}`, { signal }),
    'GET /gst/readiness',
  );
}

export async function getGstr1Summary(period: string, signal?: AbortSignal): Promise<Gstr1SummaryView> {
  return checked(
    gstr1SummaryView,
    await apiFetch<unknown>(`/gst/gstr1?period=${encodeURIComponent(period)}`, { signal }),
    'GET /gst/gstr1',
  );
}

export interface Gstr1SectionParams {
  page?: number;
  pageSize?: number;
  search?: string;
}

export async function getGstr1Section(section: string, period: string, params: Gstr1SectionParams = {}, signal?: AbortSignal): Promise<Gstr1SectionResponse> {
  const qs = new URLSearchParams({ period });
  if (params.page) qs.set('page', String(params.page));
  if (params.pageSize) qs.set('pageSize', String(params.pageSize));
  if (params.search) qs.set('search', params.search);
  return checked(gstr1SectionResponse, await apiFetch<unknown>(`/gst/gstr1/${encodeURIComponent(section)}?${qs.toString()}`, { signal }), 'GET /gst/gstr1/:section');
}

/** Every row of the HSN summary, read page by page. The screens filter and total it in the browser, so part of it would show wrong figures. */
export async function getAllGstr1HsnRows(period: string, signal?: AbortSignal): Promise<Gstr1SectionResponse> {
  const load = (page: number) => getGstr1Section('hsn', period, { page, pageSize: GSTR1_PAGE_SIZE_MAX }, signal);
  const first = await load(1);
  if (first.section !== 'hsn') return first;
  const rows = [...first.rows];
  for (let page = 2; rows.length < first.total; page += 1) {
    const next = await load(page);
    if (next.section !== 'hsn' || next.rows.length === 0) break;
    rows.push(...next.rows);
  }
  return { ...first, rows };
}

export type Gstr1ExportFormatValue = 'json' | 'offline_xlsx' | 'working_xlsx';

/**
 * `GET /gst/gstr1/export` (T-1903 #1, `gst.export`): the file as a blob. `confirmed=true` is always sent here because the UI
 * only calls this from the confirm dialog (HANDOFF section 9.4). The response carries `X-Gst-Readiness-Errors`.
 */
export function exportGstr1(period: string, format: Gstr1ExportFormatValue): Promise<BlobDownload> {
  return apiFetchBlob('/gst/gstr1/export', { period, format, confirmed: 'true' });
}

// ------------------------------------------------------------------ GSTR-2B (T-1905) and ITC match (T-1906)

/** `POST /gst/gstr2b/uploads` (`gst.create`): multipart, 202 with the upload in `queued`. The month comes from the file, never from the client. */
export async function uploadGstr2b(file: File): Promise<Gst2bUploadView> {
  const form = new FormData();
  form.append('file', file);
  return checked(gst2bUploadView, await apiFetch<unknown>('/gst/gstr2b/uploads', { method: 'POST', body: form }), 'POST /gst/gstr2b/uploads');
}

export interface Gst2bUploadsParams {
  period?: string;
  includeDiscarded?: boolean;
  page?: number;
  pageSize?: number;
}

export async function listGst2bUploads(params: Gst2bUploadsParams, signal?: AbortSignal): Promise<Gst2bUploadListResponse> {
  const qs = new URLSearchParams();
  if (params.period) qs.set('period', params.period);
  if (params.includeDiscarded) qs.set('includeDiscarded', 'true');
  qs.set('page', String(params.page ?? 1));
  qs.set('pageSize', String(params.pageSize ?? 50));
  return checked(gst2bUploadListResponse, await apiFetch<unknown>(`/gst/gstr2b/uploads?${qs.toString()}`, { signal }), 'GET /gst/gstr2b/uploads');
}

export async function getGst2bUpload(id: string, signal?: AbortSignal): Promise<Gst2bUploadView> {
  return checked(gst2bUploadView, await apiFetch<unknown>(`/gst/gstr2b/uploads/${encodeURIComponent(id)}`, { signal }), 'GET /gst/gstr2b/uploads/:id');
}

export async function discardGst2bUpload(id: string): Promise<Gst2bUploadView> {
  return checked(gst2bUploadView, await apiFetch<unknown>(`/gst/gstr2b/uploads/${encodeURIComponent(id)}/discard`, { method: 'POST' }), 'POST discard');
}

export async function retryGst2bUpload(id: string): Promise<Gst2bUploadView> {
  return checked(gst2bUploadView, await apiFetch<unknown>(`/gst/gstr2b/uploads/${encodeURIComponent(id)}/retry`, { method: 'POST' }), 'POST retry');
}

export async function getItcMatchSummary(period: string, signal?: AbortSignal): Promise<ItcMatchSummaryView> {
  return checked(
    itcMatchSummaryView,
    await apiFetch<unknown>(`/gst/itc-match/summary?period=${encodeURIComponent(period)}`, { signal }),
    'GET /gst/itc-match/summary',
  );
}

export interface ItcMatchParams {
  status?: readonly ItcMatchStatus[];
  supplierGstin?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

export async function getItcMatch(period: string, params: ItcMatchParams, signal?: AbortSignal): Promise<ItcMatchListResponse> {
  const qs = new URLSearchParams({ period });
  if (params.status && params.status.length > 0) qs.set('status', params.status.join(','));
  if (params.supplierGstin) qs.set('supplierGstin', params.supplierGstin);
  if (params.search) qs.set('search', params.search);
  qs.set('page', String(params.page ?? 1));
  qs.set('pageSize', String(params.pageSize ?? 50));
  return checked(itcMatchListResponse, await apiFetch<unknown>(`/gst/itc-match?${qs.toString()}`, { signal }), 'GET /gst/itc-match');
}

export async function getItcCandidates(period: string, rowKey: string, search: string | undefined, signal?: AbortSignal): Promise<ItcCandidatesResponse> {
  const qs = new URLSearchParams({ period, rowKey });
  if (search) qs.set('search', search);
  return checked(itcCandidatesResponse, await apiFetch<unknown>(`/gst/itc-match/candidates?${qs.toString()}`, { signal }), 'GET /gst/itc-match/candidates');
}

/** `rowKey` contains `|`, so it is URL-encoded in the path. */
export async function putItcDecision(rowKey: string, body: SetItcDecisionBody): Promise<ItcMatchRow> {
  return checked(itcMatchRow, await apiFetch<unknown>(`/gst/itc-match/decisions/${encodeURIComponent(rowKey)}`, { method: 'PUT', body }), 'PUT decision');
}

/** `gst.edit` and `purchase.create`: bills only the supplier reported become drafts. */
export async function makeDraftBills(body: MakeDraftBillsBody): Promise<MakeDraftBillsResponse> {
  return checked(makeDraftBillsResponse, await apiFetch<unknown>('/gst/itc-match/draft-bills', { method: 'POST', body }), 'POST /gst/itc-match/draft-bills');
}

export async function deleteItcDecision(rowKey: string): Promise<ItcMatchRow> {
  return checked(itcMatchRow, await apiFetch<unknown>(`/gst/itc-match/decisions/${encodeURIComponent(rowKey)}`, { method: 'DELETE' }), 'DELETE decision');
}

// ------------------------------------------------------------------ GSTR-3B (T-1907), return status (T-1908), vouchers (T-1909)

export async function getGstr3b(period: string, signal?: AbortSignal): Promise<Gstr3bView> {
  return checked(gstr3bView, await apiFetch<unknown>(`/gst/gstr3b?period=${encodeURIComponent(period)}`, { signal }), 'GET /gst/gstr3b');
}

/** `GET /gst/gstr3b/export` (`gst.export`): the working workbook. `confirmed=true` is sent because the UI calls this only from the confirm dialog (HANDOFF section 9.4). */
export function exportGstr3b(period: string): Promise<BlobDownload> {
  return apiFetchBlob('/gst/gstr3b/export', { period, format: 'xlsx', confirmed: 'true' });
}

/** `GET /gst/gstr3b/print` (`gst.print`): the branded PDF. */
export function printGstr3b(period: string): Promise<BlobDownload> {
  return apiFetchBlob('/gst/gstr3b/print', { period });
}

export type GstReturnTypeValue = 'gstr1' | 'gstr3b';

export async function listGstReturns(fy: number | undefined, signal?: AbortSignal): Promise<GstReturnListResponse> {
  const qs = fy ? `?fy=${fy}` : '';
  return checked(gstReturnListResponse, await apiFetch<unknown>(`/gst/returns${qs}`, { signal }), 'GET /gst/returns');
}

export async function getGstReturn(type: GstReturnTypeValue, period: string, signal?: AbortSignal): Promise<GstReturnPeriodView> {
  return checked(gstReturnPeriodView, await apiFetch<unknown>(`/gst/returns/${type}/${encodeURIComponent(period)}`, { signal }), 'GET /gst/returns/:type/:period');
}

export async function getGstDrift(type: GstReturnTypeValue, period: string, signal?: AbortSignal): Promise<GstDriftView> {
  return checked(gstDriftView, await apiFetch<unknown>(`/gst/returns/${type}/${encodeURIComponent(period)}/drift`, { signal }), 'GET drift');
}

export type GstReturnAction = 'prepare' | 'unprepare' | 'file' | 'reopen';

export async function transitionGstReturn(type: GstReturnTypeValue, period: string, action: GstReturnAction, body: TransitionGstReturnBody): Promise<GstReturnPeriodView> {
  return checked(
    gstReturnPeriodView,
    await apiFetch<unknown>(`/gst/returns/${type}/${encodeURIComponent(period)}/${action}`, { method: 'POST', body }),
    `POST ${action}`,
  );
}

export async function createGstVoucher(period: string, body: CreateGstVoucherBody): Promise<GstVoucherDraftResponse> {
  return checked(
    gstVoucherDraftResponse,
    await apiFetch<unknown>(`/gst/gstr3b/${encodeURIComponent(period)}/vouchers`, { method: 'POST', body }),
    'POST /gst/gstr3b/:period/vouchers',
  );
}

// ------------------------------------------------------------------------------ practice board (T-1908 #8, T-1915)

export interface PracticeGstStatusParams {
  /** Always a month; the server maps a quarterly client to its quarter. */
  period: string;
  status?: PracticeGstStatusFilter;
  search?: string;
  page?: number;
  pageSize?: number;
}

/** `GET /practice/gst/status`: every reachable client's GSTR-1 and GSTR-3B for a month. Names its firm explicitly, like the other practice reads. */
export async function getPracticeGstStatus(firmId: string, params: PracticeGstStatusParams, signal?: AbortSignal): Promise<PracticeGstStatusResponse> {
  const acting: ActingContext = { kind: 'scope', scopeType: 'ca_firm', scopeId: firmId };
  const qs = new URLSearchParams({ period: params.period });
  if (params.status) qs.set('status', params.status);
  if (params.search) qs.set('search', params.search);
  if (params.page) qs.set('page', String(params.page));
  if (params.pageSize) qs.set('pageSize', String(params.pageSize));
  return checked(practiceGstStatusResponse, await apiFetch<unknown>(`/practice/gst/status?${qs.toString()}`, { acting, signal }), 'GET /practice/gst/status');
}

export type PracticeGstAnnualParams = Partial<PracticeGstAnnualQuery> & { fy: number };

/** `GET /practice/gst/annual`: the yearly return of every reachable client (T-5803). */
export async function getPracticeGstAnnual(firmId: string, params: PracticeGstAnnualParams, signal?: AbortSignal): Promise<PracticeGstAnnualResponse> {
  const acting: ActingContext = { kind: 'scope', scopeType: 'ca_firm', scopeId: firmId };
  const qs = new URLSearchParams(Object.entries(params).flatMap(([key, value]) => (value === undefined || value === '' ? [] : [[key, String(value)]])));
  return checked(practiceGstAnnualResponse, await apiFetch<unknown>(`/practice/gst/annual?${qs.toString()}`, { acting, signal }), 'GET /practice/gst/annual');
}

/** Written at the client's own address, with that client named, so its rights and its audit log apply. */
export async function saveGstAnnualReturn(companyId: string, fy: number, body: SaveGstAnnualReturnBody): Promise<GstAnnualReturnView> {
  return checked(gstAnnualReturnView, await apiFetch<unknown>(`/gst/annual-returns/${fy}`, { method: 'PUT', body, acting: { kind: 'company', companyId } }), 'PUT /gst/annual-returns/:fy');
}

export const gstKeys = {
  practiceAnnual: (firmId: string, params: PracticeGstAnnualParams) => ['gst', 'practice-annual', firmId, params.fy, params] as const,
  practiceStatus: (firmId: string, params: PracticeGstStatusParams) =>
    ['gst', 'practice', firmId, params.period, params.status ?? '', params.search ?? '', params.page ?? 1, params.pageSize ?? 50] as const,
  gstr3b: (companyKey: string, period: string) => ['gst', companyKey, 'gstr3b', period] as const,
  returns: (companyKey: string, fy: number | undefined) => ['gst', companyKey, 'returns', fy ?? 'current'] as const,
  returnPeriod: (companyKey: string, type: string, period: string) => ['gst', companyKey, 'return', type, period] as const,
  drift: (companyKey: string, type: string, period: string) => ['gst', companyKey, 'drift', type, period] as const,
  all: ['gst'] as const,
  company: (companyKey: string) => ['gst', companyKey] as const,
  settings: (companyKey: string) => ['gst', companyKey, 'settings'] as const,
  rateClassifications: (companyKey: string) => ['gst', companyKey, 'rate-classifications'] as const,
  unitMappings: (companyKey: string) => ['gst', companyKey, 'unit-mappings'] as const,
  uqcCodes: (companyKey: string) => ['gst', companyKey, 'uqc-codes'] as const,
  readiness: (companyKey: string, period: string) => ['gst', companyKey, 'readiness', period] as const,
  gstr1: (companyKey: string, period: string) => ['gst', companyKey, 'gstr1', period] as const,
  gstr1Hsn: (companyKey: string, period: string) => ['gst', companyKey, 'gstr1', period, 'hsn-all'] as const,
  gstr1Section: (companyKey: string, period: string, section: string, params: Gstr1SectionParams) =>
    ['gst', companyKey, 'gstr1', period, 'section', section, params.page ?? 1, params.pageSize ?? 50, params.search ?? ''] as const,
  uploads: (companyKey: string, period: string) => ['gst', companyKey, 'gstr2b', 'uploads', period] as const,
  upload: (companyKey: string, id: string) => ['gst', companyKey, 'gstr2b', 'upload', id] as const,
  itcSummary: (companyKey: string, period: string) => ['gst', companyKey, 'itc', 'summary', period] as const,
  itcMatch: (companyKey: string, period: string, params: ItcMatchParams) =>
    ['gst', companyKey, 'itc', 'list', period, (params.status ?? []).join(','), params.supplierGstin ?? '', params.search ?? '', params.page ?? 1, params.pageSize ?? 50] as const,
  itcCandidates: (companyKey: string, period: string, rowKey: string, search: string) => ['gst', companyKey, 'itc', 'candidates', period, rowKey, search] as const,
};
