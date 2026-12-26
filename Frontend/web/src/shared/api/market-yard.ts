import { paginated, yardBillDetail, yardBillPreview, yardBillView, yardChargeList, yardChargeView, yardLotDetail, yardLotView, yardPartyList, yardRegister, yardSaleList } from '@books/shared';
import type { ReasonBody, YardBillBody, YardBillPreviewBody, YardBillQuery, YardChargeBody, YardChargeUpdateBody, YardLotBody, YardLotQuery, YardRegisterQuery, YardSaleBody, YardSide } from '@books/shared';

import { moduleGet, moduleSend } from './module-client.js';

const base = '/market-yard';
export const listYardCharges = (signal?: AbortSignal) => moduleGet(`${base}/charges`, yardChargeList, {}, signal);
export const createYardCharge = (body: YardChargeBody) => moduleSend('POST', `${base}/charges`, yardChargeView, body);
export const updateYardCharge = (id: string, body: YardChargeUpdateBody) => moduleSend('PUT', `${base}/charges/${id}`, yardChargeView, body);
export const listYardLots = (query: Partial<YardLotQuery>, signal?: AbortSignal) => moduleGet(`${base}/lots`, paginated(yardLotView), query, signal);
export const getYardLot = (id: string, signal?: AbortSignal) => moduleGet(`${base}/lots/${id}`, yardLotDetail, {}, signal);
export const createYardLot = (body: YardLotBody) => moduleSend('POST', `${base}/lots`, yardLotDetail, body);
export const voidYardLot = (id: string, body: ReasonBody) => moduleSend('POST', `${base}/lots/${id}/void`, yardLotDetail, body);
export const sellYardLot = (id: string, body: YardSaleBody) => moduleSend('POST', `${base}/lots/${id}/sales`, yardLotDetail, body);
export const voidYardSale = (id: string, body: ReasonBody) => moduleSend('POST', `${base}/sales/${id}/void`, yardLotDetail, body);
export const listYardParties = (side: YardSide, signal?: AbortSignal) => moduleGet(`${base}/parties`, yardPartyList, { side }, signal);
export const listYardUnbilled = (side: YardSide, partyId: string, signal?: AbortSignal) => moduleGet(`${base}/unbilled`, yardSaleList, { side, partyId }, signal);
/** Works out a bill without saving anything. */
export const previewYardBill = (body: YardBillPreviewBody) => moduleSend('POST', `${base}/bills/preview`, yardBillPreview, body);
export const createYardBill = (body: YardBillBody) => moduleSend('POST', `${base}/bills`, yardBillDetail, body);
export const listYardBills = (query: Partial<YardBillQuery>, signal?: AbortSignal) => moduleGet(`${base}/bills`, paginated(yardBillView), query, signal);
export const getYardBill = (id: string, signal?: AbortSignal) => moduleGet(`${base}/bills/${id}`, yardBillDetail, {}, signal);
export const voidYardBill = (id: string, body: ReasonBody) => moduleSend('POST', `${base}/bills/${id}/void`, yardBillDetail, body);
export const getYardRegister = (query: YardRegisterQuery, signal?: AbortSignal) => moduleGet(`${base}/register`, yardRegister, query, signal);
