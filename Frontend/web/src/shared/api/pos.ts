import { paginated, posCounter, posItemList, posQuote, posReport, posSaleDetail, posSaleView, posSettings, posShiftDetail, posShiftView, posUpiCode } from '@books/shared';
import type { PosQuoteBody, PosReportQuery, PosReturnBody, PosSaleBody, PosSettingsBody, ShiftCashBody, ShiftCloseBody, ShiftOpenBody } from '@books/shared';

import { moduleGet, moduleSend } from './module-client.js';

interface Paged {
  page: number;
  pageSize: number;
  search?: string | undefined;
}
const base = '/pos';
export const getCounter = (signal?: AbortSignal) => moduleGet(`${base}/counter`, posCounter, {}, signal);
export const getPosSettings = (signal?: AbortSignal) => moduleGet(`${base}/settings`, posSettings, {}, signal);
export const savePosSettings = (body: PosSettingsBody) => moduleSend('PUT', `${base}/settings`, posSettings, body);
export const listPosItems = (search: string, signal?: AbortSignal) => moduleGet(`${base}/items`, posItemList, { search }, signal);
export const getUpiCode = (amount: string, signal?: AbortSignal) => moduleGet(`${base}/upi-code`, posUpiCode, { amount }, signal);
export const quoteSale = (body: PosQuoteBody) => moduleSend('POST', `${base}/quote`, posQuote, body);
export const listPosSales = (query: Paged & { kind: string }, signal?: AbortSignal) => moduleGet(`${base}/sales`, paginated(posSaleView), query, signal);
export const getPosSale = (id: string, signal?: AbortSignal) => moduleGet(`${base}/sales/${id}`, posSaleDetail, {}, signal);
export const makePosSale = (body: PosSaleBody) => moduleSend('POST', `${base}/sales`, posSaleDetail, body);
export const returnPosSale = (id: string, body: PosReturnBody) => moduleSend('POST', `${base}/sales/${id}/return`, posSaleDetail, body);
export const undoPosSale = (id: string, reason: string) => moduleSend('POST', `${base}/sales/${id}/undo`, posSaleDetail, { reason });
export const listShifts = (query: Paged & { show: string }, signal?: AbortSignal) => moduleGet(`${base}/shifts`, paginated(posShiftView), query, signal);
export const getShift = (id: string, signal?: AbortSignal) => moduleGet(`${base}/shifts/${id}`, posShiftDetail, {}, signal);
export const openShift = (body: ShiftOpenBody) => moduleSend('POST', `${base}/shifts`, posShiftDetail, body);
export const moveShiftCash = (id: string, body: ShiftCashBody) => moduleSend('POST', `${base}/shifts/${id}/cash`, posShiftDetail, body);
export const closeShift = (id: string, body: ShiftCloseBody) => moduleSend('POST', `${base}/shifts/${id}/close`, posShiftDetail, body);
export const settleShift = (id: string, reason: string) => moduleSend('POST', `${base}/shifts/${id}/settle`, posShiftDetail, { reason });
export const getPosReport = (query: PosReportQuery, signal?: AbortSignal) => moduleGet(`${base}/report`, posReport, query, signal);
