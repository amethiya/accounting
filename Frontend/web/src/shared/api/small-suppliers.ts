import { smallBillListResponse, smallBillView, smallSupplierListResponse, smallSupplierSummary, smallSupplierView } from '@books/shared';
import type { SmallBillAcceptedBody, SmallBillListQuery, SmallBillView, SmallSupplierBody, SmallSupplierListQuery } from '@books/shared';

import { moduleGet, moduleSend } from './module-client.js';

export const getSmallSupplierSummary = (signal?: AbortSignal) => moduleGet('/small-suppliers/summary', smallSupplierSummary, {}, signal);
export const listSmallBills = (query: Partial<SmallBillListQuery>, signal?: AbortSignal) => moduleGet('/small-suppliers/bills', smallBillListResponse, query, signal);
export const listSmallSuppliers = (query: Partial<SmallSupplierListQuery>, signal?: AbortSignal) => moduleGet('/small-suppliers/suppliers', smallSupplierListResponse, query, signal);
export const saveSmallSupplier = (id: string, body: SmallSupplierBody) => moduleSend('PUT', `/small-suppliers/suppliers/${id}`, smallSupplierView, body);
export const saveSmallBillAccepted = (bill: Pick<SmallBillView, 'type' | 'id'>, body: SmallBillAcceptedBody) =>
  moduleSend('PUT', `/small-suppliers/bills/${bill.type}/${bill.id}/accepted`, smallBillView, body);
