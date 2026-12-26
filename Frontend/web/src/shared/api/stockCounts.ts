import { paginated, stockCountDetail, stockCountScanResult, stockCountView } from '@books/shared';
import type { StockCountBody, StockCountLinesBody, StockCountListQuery } from '@books/shared';

import { moduleGet, moduleSend } from './module-client.js';

const base = '/inventory/counts';
export const listStockCounts = (query: Partial<StockCountListQuery>, signal?: AbortSignal) => moduleGet(base, paginated(stockCountView), query, signal);
export const createStockCount = (body: StockCountBody) => moduleSend('POST', base, stockCountDetail, body);
export const getStockCount = (id: string, signal?: AbortSignal) => moduleGet(`${base}/${id}`, stockCountDetail, {}, signal);
export const saveStockCountLines = (id: string, body: StockCountLinesBody) => moduleSend('PATCH', `${base}/${id}/lines`, stockCountDetail, body);
export const addStockCountItems = (id: string, itemIds: string[]) => moduleSend('POST', `${base}/${id}/items`, stockCountDetail, { itemIds });
export const scanIntoStockCount = (id: string, code: string) => moduleSend('POST', `${base}/${id}/scan`, stockCountScanResult, { code });
export const finishStockCount = (id: string, version: number) => moduleSend('POST', `${base}/${id}/finish`, stockCountDetail, { version });
export const discardStockCount = (id: string, version: number) => moduleSend('POST', `${base}/${id}/discard`, stockCountDetail, { version });
