import {
  bulkCustomerLoginResponse,
  customerLoginList,
  customerLoginSecret,
  customerLoginView,
  customerSizeResponse,
  firmMonthListView,
  portalMonthsView,
  portalStatusResponse,
  portalSummaryView,
  portalUploadListResponse,
  portalUploadResponse,
  portalUploadView,
  portalWhatsAppView,
  practiceCustomerListResponse,
  practiceMonthListResponse,
  practiceUploadListResponse,
  remindMonthResponse,
} from '@books/shared';
import type {
  BulkCustomerLoginInput,
  CompanyMonthListBody,
  CreateCustomerLoginInput,
  CustomerSizeBody,
  FirmMonthList,
  MarkMonthBody,
  PortalStatusBody,
  PortalUploadFields,
  PortalUploadListQuery,
  PortalUseBody,
  PracticeCustomerListQuery,
  PracticeMonthListQuery,
  PracticeUploadListQuery,
  RemindMonthBody,
} from '@books/shared';
import type { z } from 'zod';

import { apiFetch, apiFetchBlob } from './client.js';
import type { BlobDownload } from './client.js';
import type { ActingContext } from '../model/session.store.js';

/** Typed calls for the customer portal. Checked against the shared schemas in dev builds only (the `files.ts` convention). */
const CONTRACT_CHECK_ENABLED = import.meta.env.DEV;

function checked<S extends z.ZodTypeAny>(schema: S, raw: unknown, what: string): z.infer<S> {
  if (CONTRACT_CHECK_ENABLED) {
    const result = schema.safeParse(raw);
    if (!result.success) throw new Error(`shared/api/customerPortal.ts: ${what} did not match the shared schema: ${result.error.message}`);
  }
  return raw as z.infer<S>;
}

function withQuery(path: string, query: object): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

const inFirm = (firmId: string): ActingContext => ({ kind: 'scope', scopeType: 'ca_firm', scopeId: firmId });

// ---------------------------------------------------------------- one customer's papers
// `companyId` is named on every call, so an accountant can work on a customer's papers from the firm's own inbox.

export async function getPapersSummary(companyId: string, signal?: AbortSignal) {
  return checked(portalSummaryView, await apiFetch<unknown>('/portal/summary', { companyId, signal }), 'GET /portal/summary');
}

export async function listPapers(companyId: string, query: Partial<PortalUploadListQuery>, signal?: AbortSignal) {
  return checked(portalUploadListResponse, await apiFetch<unknown>(withQuery('/portal/uploads', query), { companyId, signal }), 'GET /portal/uploads');
}

/** The text fields go first (the server reads them before the files). */
export async function sendPapers(companyId: string, fields: PortalUploadFields, files: readonly File[]) {
  const form = new FormData();
  form.append('kind', fields.kind);
  form.append('period', fields.period);
  if (fields.note) form.append('note', fields.note);
  for (const file of files) form.append('file', file, file.name);
  return checked(portalUploadResponse, await apiFetch<unknown>('/portal/uploads', { method: 'POST', body: form, companyId }), 'POST /portal/uploads');
}

export function fetchPaper(companyId: string, id: string, options: { inline?: boolean; signal?: AbortSignal | undefined } = {}): Promise<BlobDownload> {
  return apiFetchBlob(`/portal/uploads/${encodeURIComponent(id)}/content`, options.inline ? { inline: '1' } : {}, options.signal, companyId);
}

export async function markPapers(companyId: string, body: PortalStatusBody) {
  return checked(portalStatusResponse, await apiFetch<unknown>('/portal/uploads/status', { method: 'POST', body, companyId }), 'POST /portal/uploads/status');
}

export async function putPaperToUse(companyId: string, id: string, body: PortalUseBody) {
  return checked(portalUploadView, await apiFetch<unknown>(`/portal/uploads/${encodeURIComponent(id)}/use`, { method: 'POST', body, companyId }), 'POST /portal/uploads/:id/use');
}

export async function removePaper(companyId: string, id: string): Promise<void> {
  await apiFetch<unknown>(`/portal/uploads/${encodeURIComponent(id)}`, { method: 'DELETE', companyId });
}

/** One ZIP. From the firm's inbox it may hold papers of many customers, one folder each. */
export function downloadPapers(from: { companyId: string } | { firmId: string }, ids: readonly string[]): Promise<BlobDownload> {
  return 'firmId' in from
    ? apiFetch<BlobDownload>('/practice/portal/uploads/download', { method: 'POST', body: { ids }, acting: inFirm(from.firmId), responseType: 'blob' })
    : apiFetch<BlobDownload>('/portal/uploads/download', { method: 'POST', body: { ids }, companyId: from.companyId, responseType: 'blob' });
}

// ---------------------------------------------------------------- the accountant's side

export async function listFirmPapers(firmId: string, query: Partial<PracticeUploadListQuery>, signal?: AbortSignal) {
  return checked(practiceUploadListResponse, await apiFetch<unknown>(withQuery('/practice/portal/uploads', query), { acting: inFirm(firmId), signal }), 'GET /practice/portal/uploads');
}

export type PortalCustomersParams = Partial<PracticeCustomerListQuery> & Pick<PracticeCustomerListQuery, 'period'>;

export async function listPortalCustomers(firmId: string, query: PortalCustomersParams, signal?: AbortSignal) {
  return checked(practiceCustomerListResponse, await apiFetch<unknown>(withQuery('/practice/portal/customers', query), { acting: inFirm(firmId), signal }), 'GET /practice/portal/customers');
}

export async function setCustomerSize(firmId: string, body: CustomerSizeBody) {
  return checked(customerSizeResponse, await apiFetch<unknown>('/practice/portal/customers/size', { method: 'PUT', body, acting: inFirm(firmId) }), 'PUT /practice/portal/customers/size');
}

const loginsPath = (companyId: string) => `/practice/portal/customers/${encodeURIComponent(companyId)}/logins`;

export async function listCustomerLogins(firmId: string, companyId: string, signal?: AbortSignal) {
  return checked(customerLoginList, await apiFetch<unknown>(loginsPath(companyId), { acting: inFirm(firmId), signal }), 'GET logins');
}

export async function createCustomerLogin(firmId: string, companyId: string, body: CreateCustomerLoginInput) {
  return checked(customerLoginSecret, await apiFetch<unknown>(loginsPath(companyId), { method: 'POST', body, acting: inFirm(firmId) }), 'POST logins');
}

export async function createCustomerLogins(firmId: string, body: BulkCustomerLoginInput) {
  return checked(bulkCustomerLoginResponse, await apiFetch<unknown>('/practice/portal/logins/bulk', { method: 'POST', body, acting: inFirm(firmId) }), 'POST logins/bulk');
}

export async function resetCustomerPassword(firmId: string, id: string) {
  return checked(customerLoginSecret, await apiFetch<unknown>(`/practice/portal/logins/${encodeURIComponent(id)}/reset-password`, { method: 'POST', acting: inFirm(firmId) }), 'POST reset-password');
}

export async function turnCustomerLogin(firmId: string, id: string, to: 'on' | 'off') {
  return checked(customerLoginView, await apiFetch<unknown>(`/practice/portal/logins/${encodeURIComponent(id)}/turn-${to}`, { method: 'POST', acting: inFirm(firmId) }), `POST turn-${to}`);
}

// ---------------------------------------------------------------- the monthly paper list

export async function getMonths(companyId: string, signal?: AbortSignal) {
  return checked(portalMonthsView, await apiFetch<unknown>('/portal/months', { companyId, signal }), 'GET /portal/months');
}

export async function markMonth(companyId: string, body: MarkMonthBody) {
  return checked(portalMonthsView, await apiFetch<unknown>('/portal/months/mark', { method: 'POST', body, companyId }), 'POST /portal/months/mark');
}

export async function setCompanyMonthList(companyId: string, body: CompanyMonthListBody) {
  return checked(portalMonthsView, await apiFetch<unknown>('/portal/month-list', { method: 'PUT', body, companyId }), 'PUT /portal/month-list');
}

export async function listFirmMonths(firmId: string, query: Partial<PracticeMonthListQuery> & Pick<PracticeMonthListQuery, 'period'>, signal?: AbortSignal) {
  return checked(practiceMonthListResponse, await apiFetch<unknown>(withQuery('/practice/portal/months', query), { acting: inFirm(firmId), signal }), 'GET /practice/portal/months');
}

export async function remindCustomers(firmId: string, body: RemindMonthBody) {
  return checked(remindMonthResponse, await apiFetch<unknown>('/practice/portal/months/remind', { method: 'POST', body, acting: inFirm(firmId) }), 'POST /practice/portal/months/remind');
}

export async function getFirmMonthList(firmId: string, signal?: AbortSignal) {
  return checked(firmMonthListView, await apiFetch<unknown>('/practice/portal/month-list', { acting: inFirm(firmId), signal }), 'GET /practice/portal/month-list');
}

export async function setFirmMonthList(firmId: string, body: FirmMonthList) {
  return checked(firmMonthListView, await apiFetch<unknown>('/practice/portal/month-list', { method: 'PUT', body, acting: inFirm(firmId) }), 'PUT /practice/portal/month-list');
}

/** The number customers can send photos to by WhatsApp; null when none is connected. */
export async function getWhatsApp(from: { companyId: string } | { firmId: string }, signal?: AbortSignal) {
  const raw =
    'firmId' in from
      ? await apiFetch<unknown>('/practice/portal/whatsapp', { acting: inFirm(from.firmId), signal })
      : await apiFetch<unknown>('/portal/whatsapp', { companyId: from.companyId, signal });
  return checked(portalWhatsAppView, raw, 'GET whatsapp');
}
