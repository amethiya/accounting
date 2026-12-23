import { jobChallan, jobOrderDetail, jobOrderView, jobOutList, jobRegister, paginated } from '@books/shared';
import type { JobFinishBody, JobGoodsBody, JobOrderBody, JobOrderListQuery, JobOrderUpdateBody, JobRegisterQuery, JobSide, ReasonBody } from '@books/shared';

import { moduleGet, moduleSend } from './module-client.js';

const base = '/job-work';
export const listJobOrders = (query: Partial<JobOrderListQuery>, signal?: AbortSignal) => moduleGet(`${base}/orders`, paginated(jobOrderView), query, signal);
export const getJobOrder = (id: string, signal?: AbortSignal) => moduleGet(`${base}/orders/${id}`, jobOrderDetail, {}, signal);
export const createJobOrder = (body: JobOrderBody) => moduleSend('POST', `${base}/orders`, jobOrderDetail, body);
export const updateJobOrder = (id: string, body: JobOrderUpdateBody) => moduleSend('PUT', `${base}/orders/${id}`, jobOrderDetail, body);
export const cancelJobOrder = (id: string, body: ReasonBody) => moduleSend('POST', `${base}/orders/${id}/cancel`, jobOrderDetail, body);
export const closeJobOrder = (id: string, version: number) => moduleSend('POST', `${base}/orders/${id}/close`, jobOrderDetail, { version });
export const moveJobGoods = (id: string, body: JobGoodsBody) => moduleSend('POST', `${base}/orders/${id}/goods`, jobOrderDetail, body);
export const finishJobGoods = (id: string, body: JobFinishBody) => moduleSend('POST', `${base}/orders/${id}/finish`, jobOrderDetail, body);
export const undoJobMove = (moveId: string, reason: string) => moduleSend('POST', `${base}/moves/${moveId}/undo`, jobOrderDetail, { reason });
export const getJobChallan = (moveId: string, signal?: AbortSignal) => moduleGet(`${base}/moves/${moveId}/challan`, jobChallan, {}, signal);
export const listJobGoodsOut = (side: JobSide, signal?: AbortSignal) => moduleGet(`${base}/out`, jobOutList, { side }, signal);
export const getJobRegister = (query: JobRegisterQuery, signal?: AbortSignal) => moduleGet(`${base}/register`, jobRegister, query, signal);
