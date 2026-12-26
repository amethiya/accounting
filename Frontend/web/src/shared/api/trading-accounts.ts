import { paginated, tradingAccountList, tradingAccountView, tradingAssignResult, tradingItemView, tradingLedgerList, tradingReport } from '@books/shared';
import type { TradingAccountBody, TradingAccountUpdateBody, TradingAssignBody, TradingItemQuery, TradingReportQuery } from '@books/shared';

import { moduleGet, moduleSend } from './module-client.js';

const base = '/trading-accounts';
export const listTradingAccounts = (signal?: AbortSignal) => moduleGet(base, tradingAccountList, {}, signal);
export const createTradingAccount = (body: TradingAccountBody) => moduleSend('POST', base, tradingAccountView, body);
export const updateTradingAccount = (id: string, body: TradingAccountUpdateBody) => moduleSend('PUT', `${base}/${id}`, tradingAccountView, body);
export const listTradingItems = (query: Partial<TradingItemQuery>, signal?: AbortSignal) => moduleGet(`${base}/items`, paginated(tradingItemView), query, signal);
export const listTradingLedgers = (signal?: AbortSignal) => moduleGet(`${base}/ledgers`, tradingLedgerList, {}, signal);
export const assignTradingItems = (body: TradingAssignBody) => moduleSend('PUT', `${base}/items`, tradingAssignResult, body);
export const assignTradingLedgers = (body: TradingAssignBody) => moduleSend('PUT', `${base}/ledgers`, tradingAssignResult, body);
export const getTradingReport = (query: TradingReportQuery, signal?: AbortSignal) => moduleGet(`${base}/report`, tradingReport, query, signal);
