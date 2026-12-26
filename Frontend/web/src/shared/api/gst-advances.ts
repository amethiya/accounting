import { gstAdvance, gstAdvanceInvoiceList, gstAdvanceList, gstAdvanceReceiptList } from '@books/shared';
import type { GstAdvanceBody, GstAdvanceUndoUseBody, GstAdvanceUseBody, ReasonBody } from '@books/shared';

import { moduleGet, moduleSend } from './module-client.js';

/** T-6704: GST on money received before the invoice. */
export const listGstAdvances = (signal?: AbortSignal) => moduleGet('/gst/advances', gstAdvanceList, {}, signal);
export const listGstAdvanceReceipts = (signal?: AbortSignal) => moduleGet('/gst/advances/receipts', gstAdvanceReceiptList, {}, signal);
export const listGstAdvanceInvoices = (id: string, signal?: AbortSignal) => moduleGet(`/gst/advances/${id}/invoices`, gstAdvanceInvoiceList, {}, signal);
export const recordGstAdvance = (body: GstAdvanceBody) => moduleSend('POST', '/gst/advances', gstAdvance, body);
export const applyGstAdvance = (id: string, body: GstAdvanceUseBody) => moduleSend('POST', `/gst/advances/${id}/use`, gstAdvance, body);
export const undoGstAdvanceUse = (id: string, body: GstAdvanceUndoUseBody) => moduleSend('POST', `/gst/advances/${id}/undo-use`, gstAdvance, body);
export const cancelGstAdvance = (id: string, body: ReasonBody) => moduleSend('POST', `/gst/advances/${id}/cancel`, gstAdvance, body);
