import {
  billMatchView,
  goodsReceiptDetail,
  goodsReceiptView,
  openOrderView,
  paginated,
  procurementSettingsBody,
  receivableOrder,
  recordIdParams,
  requisitionDetail,
  requisitionView,
  supplierScoreRow,
} from '@books/shared';
import type { GoodsReceiptBody, ProcurementSettings, ReasonBody, RequisitionBody, RequisitionDecisionBody, RequisitionOrderBody, RequisitionUpdateBody, SupplierScoreQuery } from '@books/shared';
import { z } from 'zod';

import { moduleGet, moduleSend } from './module-client.js';

interface Paged {
  page: number;
  pageSize: number;
  search?: string | undefined;
}
const base = '/procurement';
export const listRequisitions = (query: Paged & { status: string }, signal?: AbortSignal) => moduleGet(`${base}/requisitions`, paginated(requisitionView), query, signal);
export const getRequisition = (id: string, signal?: AbortSignal) => moduleGet(`${base}/requisitions/${id}`, requisitionDetail, {}, signal);
export const createRequisition = (body: RequisitionBody) => moduleSend('POST', `${base}/requisitions`, requisitionDetail, body);
export const updateRequisition = (id: string, body: RequisitionUpdateBody) => moduleSend('PUT', `${base}/requisitions/${id}`, requisitionDetail, body);
export const submitRequisition = (id: string, version: number) => moduleSend('POST', `${base}/requisitions/${id}/submit`, requisitionDetail, { version });
export const decideRequisition = (id: string, body: RequisitionDecisionBody) => moduleSend('POST', `${base}/requisitions/${id}/decision`, requisitionDetail, body);
export const cancelRequisition = (id: string, body: ReasonBody) => moduleSend('POST', `${base}/requisitions/${id}/cancel`, requisitionDetail, body);
export const orderRequisition = (id: string, body: RequisitionOrderBody) => moduleSend('POST', `${base}/requisitions/${id}/order`, recordIdParams, body);
export const listOpenOrders = (query: Paged & { show: string }, signal?: AbortSignal) => moduleGet(`${base}/orders`, paginated(openOrderView), query, signal);
export const getReceivableOrder = (id: string, signal?: AbortSignal) => moduleGet(`${base}/orders/${id}`, receivableOrder, {}, signal);
export const billReceivedGoods = (orderId: string) => moduleSend('POST', `${base}/orders/${orderId}/bill`, recordIdParams);
export const listGoodsReceipts = (query: Paged, signal?: AbortSignal) => moduleGet(`${base}/receipts`, paginated(goodsReceiptView), query, signal);
export const getGoodsReceipt = (id: string, signal?: AbortSignal) => moduleGet(`${base}/receipts/${id}`, goodsReceiptDetail, {}, signal);
export const receiveGoods = (body: GoodsReceiptBody) => moduleSend('POST', `${base}/receipts`, goodsReceiptDetail, body);
export const voidGoodsReceipt = (id: string, body: ReasonBody) => moduleSend('POST', `${base}/receipts/${id}/void`, goodsReceiptDetail, body);
export const listBillMatches = (query: Paged & { show: string }, signal?: AbortSignal) => moduleGet(`${base}/bills`, paginated(billMatchView), query, signal);
export const acceptBillDifference = (id: string, reason: string) => moduleSend('POST', `${base}/bills/${id}/accept`, billMatchView, { reason });
export const getSupplierScores = (query: SupplierScoreQuery, signal?: AbortSignal) => moduleGet(`${base}/suppliers`, z.object({ data: z.array(supplierScoreRow) }), query, signal);
export const getProcurementSettings = (signal?: AbortSignal) => moduleGet(`${base}/settings`, procurementSettingsBody, {}, signal);
export const saveProcurementSettings = (body: ProcurementSettings) => moduleSend('PUT', `${base}/settings`, procurementSettingsBody, body);
