import { gstConnectTestResult, gstConnectView } from '@books/shared';
import type { GstConnectSettingsBody, GstConnectTestResult, GstConnectView } from '@books/shared';

import { apiFetch } from './client.js';

/** T-7101: the GST company that passes e-invoices and e-way bills on. The key goes in and never comes back. */
const BASE = '/admin/gst-connection';
const send = async (method: 'PUT' | 'DELETE', path: string, body?: unknown): Promise<GstConnectView> => gstConnectView.parse(await apiFetch<unknown>(`${BASE}${path}`, { method, ...(body === undefined ? {} : { body }) }));

export async function getGstConnection(signal?: AbortSignal): Promise<GstConnectView> {
  return gstConnectView.parse(await apiFetch<unknown>(BASE, signal ? { signal } : {}));
}
export const saveGstConnection = (body: GstConnectSettingsBody) => send('PUT', '', body);
export const setGstConnectionKey = (key: string) => send('PUT', '/key', { key });
export const removeGstConnectionKey = () => send('DELETE', '/key');
export const switchGstConnection = (on: boolean) => send('PUT', '/switch', { on });
export async function testGstConnection(): Promise<GstConnectTestResult> {
  return gstConnectTestResult.parse(await apiFetch<unknown>(`${BASE}/test`, { method: 'POST' }));
}
