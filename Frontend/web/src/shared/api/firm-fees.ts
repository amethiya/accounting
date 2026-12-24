import { FIRM_FEES_BILL_MAX, billFirmFeesResponse, firmFeeListResponse, firmFeeOptionsResponse } from '@books/shared';
import type { BillFirmFeesBody, BillFirmFeesResponse, FirmFeeListQuery, FirmFeeListResponse, FirmFeeOptionsResponse, SaveFirmFeeSettingsBody, SetFirmFeesBody } from '@books/shared';

import { apiFetch } from './client.js';
import type { ActingContext } from '../model/session.store.js';

/** An accounting firm's fees (T-5802). Every call names its firm, or the firm's own company, explicitly. */
const inFirm = (firmId: string): ActingContext => ({ kind: 'scope', scopeType: 'ca_firm', scopeId: firmId });

export async function listFirmFees(firmId: string, query: FirmFeeListQuery, signal?: AbortSignal): Promise<FirmFeeListResponse> {
  const qs = new URLSearchParams(Object.entries(query).flatMap(([key, value]) => (value === undefined || value === '' ? [] : [[key, String(value)]])));
  return firmFeeListResponse.parse(await apiFetch<unknown>(`/practice/fees?${qs.toString()}`, { acting: inFirm(firmId), signal }));
}
export async function setFirmFees(firmId: string, body: SetFirmFeesBody): Promise<void> {
  await apiFetch<unknown>('/practice/fees', { method: 'PUT', body, acting: inFirm(firmId) });
}
export async function removeFirmFee(firmId: string, companyId: string, version: number): Promise<void> {
  await apiFetch<unknown>(`/practice/fees/${companyId}?version=${version}`, { method: 'DELETE', acting: inFirm(firmId) });
}
export async function getFirmFeeOptions(firmId: string, companyId: string | null, signal?: AbortSignal): Promise<FirmFeeOptionsResponse> {
  return firmFeeOptionsResponse.parse(await apiFetch<unknown>(`/practice/fees/options${companyId ? `?companyId=${companyId}` : ''}`, { acting: inFirm(firmId), signal }));
}
export async function saveFirmFeeSettings(firmId: string, body: SaveFirmFeeSettingsBody): Promise<void> {
  await apiFetch<unknown>('/practice/fees/settings', { method: 'PUT', body, acting: inFirm(firmId) });
}

/**
 * Bills the clients a few at a time in the books of the firm's own company, and tells `onProgress` how many are through.
 * A failure stops it; what was billed until then stays billed, and pressing again carries on with the rest.
 */
export async function billFirmFees(ownCompanyId: string, body: BillFirmFeesBody, onProgress: (done: number) => void): Promise<BillFirmFeesResponse> {
  const total: BillFirmFeesResponse = { created: 0, posted: 0, leftAsDraft: [], notBilled: [] };
  for (let at = 0; at < body.companyIds.length; at += FIRM_FEES_BILL_MAX) {
    const companyIds = body.companyIds.slice(at, at + FIRM_FEES_BILL_MAX);
    const part = billFirmFeesResponse.parse(await apiFetch<unknown>('/firm-fees/invoices', { method: 'POST', body: { ...body, companyIds }, acting: { kind: 'company', companyId: ownCompanyId } }));
    total.created += part.created;
    total.posted += part.posted;
    total.leftAsDraft.push(...part.leftAsDraft);
    total.notBilled.push(...part.notBilled);
    onProgress(at + companyIds.length);
  }
  return total;
}

export const firmFeeKeys = {
  firm: (firmId: string) => ['firm-fees', firmId] as const,
  list: (firmId: string, query: FirmFeeListQuery) => ['firm-fees', firmId, 'list', query.month, query] as const,
  options: (firmId: string, companyId: string | null) => ['firm-fees', firmId, 'options', companyId ?? ''] as const,
};
