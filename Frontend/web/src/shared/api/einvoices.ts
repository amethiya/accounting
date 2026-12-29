import { einvoiceAnswerResult, einvoiceDetail, einvoiceListResponse, einvoiceSetup, gstConnectStatus } from '@books/shared';
import type { EinvoiceDetailsBody, EinvoiceDocType, EinvoiceNumberBody, EinvoiceSettingsBody, EinvoiceStatus, GovernmentCancelBody } from '@books/shared';

import { apiFetchBlob } from './client.js';
import { moduleGet, moduleSend } from './module-client.js';

/** T-7102: e-invoices by file or directly, and T-7101: whether this company uses the direct connection. */
const BASE = '/gst/einvoices';
export interface EinvoiceListParams {
  from: string;
  to: string;
  docType: EinvoiceDocType;
  status?: EinvoiceStatus | undefined;
  search?: string | undefined;
  page: number;
  pageSize: number;
}
export const listEinvoices = (params: EinvoiceListParams, signal?: AbortSignal) => moduleGet(BASE, einvoiceListResponse, params, signal);
export const getEinvoiceSetup = (signal?: AbortSignal) => moduleGet(`${BASE}/setup`, einvoiceSetup, {}, signal);
export const saveEinvoiceSettings = (body: EinvoiceSettingsBody) => moduleSend('PUT', `${BASE}/settings`, einvoiceSetup, body);
export const getEinvoice = (documentId: string, signal?: AbortSignal) => moduleGet(`${BASE}/documents/${documentId}`, einvoiceDetail, {}, signal);
export const saveEinvoiceDetails = (documentId: string, body: EinvoiceDetailsBody) => moduleSend('PUT', `${BASE}/documents/${documentId}`, einvoiceDetail, body);
export const saveEinvoiceNumber = (documentId: string, body: EinvoiceNumberBody) => moduleSend('POST', `${BASE}/documents/${documentId}/number`, einvoiceDetail, body);
export const makeEinvoice = (documentId: string) => moduleSend('POST', `${BASE}/documents/${documentId}/generate`, einvoiceDetail);
export const cancelEinvoice = (documentId: string, body: GovernmentCancelBody) => moduleSend('POST', `${BASE}/documents/${documentId}/cancel`, einvoiceDetail, body);
export const downloadEinvoiceFile = (ids: readonly string[]) => apiFetchBlob(`${BASE}/file`, { ids: ids.join(',') });
export function uploadEinvoiceAnswer(file: File) {
  const form = new FormData();
  form.append('file', file, file.name);
  return moduleSend('POST', `${BASE}/answer`, einvoiceAnswerResult, form);
}
export const switchGstConnection = (on: boolean) => moduleSend('PUT', '/gst/connection', gstConnectStatus, { on });
