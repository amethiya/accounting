import { memoDetail, memoListResponse } from '@books/shared';
import type { MemoBody, MemoConvertBody, MemoUpdateBody } from '@books/shared';

import { moduleGet, moduleSend } from './module-client.js';

export interface MemoListParams {
  page: number;
  pageSize: number;
  search?: string | undefined;
  status?: string | undefined;
}

/** Memo entries (T-6504). */
export const listMemos = (params: MemoListParams, signal?: AbortSignal) => moduleGet('/accounting/memos', memoListResponse, params, signal);
export const getMemo = (id: string, signal?: AbortSignal) => moduleGet(`/accounting/memos/${id}`, memoDetail, {}, signal);
export const createMemo = (body: MemoBody) => moduleSend('POST', '/accounting/memos', memoDetail, body);
export const updateMemo = (id: string, body: MemoUpdateBody) => moduleSend('PUT', `/accounting/memos/${id}`, memoDetail, body);
export const convertMemo = (id: string, body: MemoConvertBody) => moduleSend('POST', `/accounting/memos/${id}/convert`, memoDetail, body);
export const cancelMemo = (id: string, version: number) => moduleSend('POST', `/accounting/memos/${id}/cancel`, memoDetail, { version });
