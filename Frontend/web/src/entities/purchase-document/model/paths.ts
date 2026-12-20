import { PURCHASE_SEGMENT } from '../../../shared/api/purchase.js';
import type { PurchaseSegmentType } from '../../../shared/api/purchase.js';

/** Where the purchase screens live (T-1411 D1). `/purchase` lands on Bills; orders and debit notes (T-1413, T-1414) add theirs. */
export const PURCHASE_PATH = '/purchase';
export const BILLS_PATH = '/purchase/bills';
export const NEW_BILL_PATH = `${BILLS_PATH}/new`;
export const ORDERS_PATH = '/purchase/orders';
export const NEW_ORDER_PATH = `${ORDERS_PATH}/new`;
export const DEBIT_NOTES_PATH = '/purchase/debit-notes';
export const debitNotePath = (id: string): string => `${DEBIT_NOTES_PATH}/${id}`;
export const orderPath = (id: string): string => `${ORDERS_PATH}/${id}`;
export const billPath = (id: string): string => `${BILLS_PATH}/${id}`;

export const purchaseListPath = (type: PurchaseSegmentType): string => `/purchase/${PURCHASE_SEGMENT[type]}`;
export const purchaseNewPath = (type: PurchaseSegmentType): string => `${purchaseListPath(type)}/new`;
export const purchaseDocumentPath = (type: PurchaseSegmentType, id: string): string => `${purchaseListPath(type)}/${id}`;
