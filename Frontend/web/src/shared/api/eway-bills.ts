import { ewayBillDetail, ewayBillListResponse, ewaySetup } from '@books/shared';
import type { EwayBillBody, EwayBillNumberBody, EwayBillStatus, EwayBillDocType, EwayPlaceBody, EwaySettingsBody, EwayTransporterBody, EwayVehicleBody, GovernmentCancelBody } from '@books/shared';

import { apiFetchBlob } from './client.js';
import { moduleGet, moduleSend } from './module-client.js';

/** T-6706: e-way bill details, the portal's bulk-upload file, and the number that comes back. */
const BASE = '/gst/eway-bills';
export interface EwayBillListParams {
  from: string;
  to: string;
  docType: EwayBillDocType;
  status?: EwayBillStatus | undefined;
  search?: string | undefined;
  page: number;
  pageSize: number;
}
export const listEwayBills = (params: EwayBillListParams, signal?: AbortSignal) => moduleGet(BASE, ewayBillListResponse, params, signal);
export const getEwaySetup = (signal?: AbortSignal) => moduleGet(`${BASE}/setup`, ewaySetup, {}, signal);
export const getEwayBill = (documentId: string, signal?: AbortSignal) => moduleGet(`${BASE}/documents/${documentId}`, ewayBillDetail, {}, signal);
export const saveEwayBill = (documentId: string, body: EwayBillBody) => moduleSend('PUT', `${BASE}/documents/${documentId}`, ewayBillDetail, body);
export const saveEwayNumber = (documentId: string, body: EwayBillNumberBody) => moduleSend('POST', `${BASE}/documents/${documentId}/number`, ewayBillDetail, body);
export const cancelEwayBill = (documentId: string, body: GovernmentCancelBody) => moduleSend('POST', `${BASE}/documents/${documentId}/cancel`, ewayBillDetail, body);
export const makeEwayBill = (documentId: string) => moduleSend('POST', `${BASE}/documents/${documentId}/generate`, ewayBillDetail);
export const changeEwayVehicle = (documentId: string, body: EwayVehicleBody) => moduleSend('POST', `${BASE}/documents/${documentId}/vehicle`, ewayBillDetail, body);
export const saveEwaySettings = (body: EwaySettingsBody) => moduleSend('PUT', `${BASE}/settings`, ewaySetup, body);
type Saved = { id: string; version: number } | null;
export const saveEwayPlace = (at: Saved, body: EwayPlaceBody) => moduleSend(at ? 'PUT' : 'POST', at ? `${BASE}/places/${at.id}` : `${BASE}/places`, ewaySetup, at ? { ...body, version: at.version } : body);
export const saveEwayTransporter = (at: Saved, body: EwayTransporterBody) =>
  moduleSend(at ? 'PUT' : 'POST', at ? `${BASE}/transporters/${at.id}` : `${BASE}/transporters`, ewaySetup, at ? { ...body, version: at.version } : body);
export const downloadEwayFile = (ids: readonly string[]) => apiFetchBlob(`${BASE}/file`, { ids: ids.join(',') });
