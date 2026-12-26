import { paginated, scripView, shareGains, shareHoldings, shareTradeView } from '@books/shared';
import type { ReasonBody, ScripBody, ScripListQuery, ScripPriceBody, ScripUpdateBody, ShareTradeBody, ShareTradeQuery } from '@books/shared';

import { moduleGet, moduleSend } from './module-client.js';

export const listScrips = (query: Partial<ScripListQuery>, signal?: AbortSignal) => moduleGet('/shares/scrips', paginated(scripView), query, signal);
export const createScrip = (body: ScripBody) => moduleSend('POST', '/shares/scrips', scripView, body);
export const updateScrip = (id: string, body: ScripUpdateBody) => moduleSend('PUT', `/shares/scrips/${id}`, scripView, body);
export const setScripPrice = (id: string, body: ScripPriceBody) => moduleSend('PUT', `/shares/scrips/${id}/price`, scripView, body);
export const listShareTrades = (query: Partial<ShareTradeQuery>, signal?: AbortSignal) => moduleGet('/shares/trades', paginated(shareTradeView), query, signal);
export const createShareTrade = (body: ShareTradeBody) => moduleSend('POST', '/shares/trades', shareTradeView, body);
export const undoShareTrade = (id: string, body: ReasonBody) => moduleSend('POST', `/shares/trades/${id}/undo`, shareTradeView, body);
export const getShareHoldings = (signal?: AbortSignal) => moduleGet('/shares/holdings', shareHoldings, {}, signal);
export const getShareGains = (fyStart: string | undefined, signal?: AbortSignal) => moduleGet('/shares/gains', shareGains, { fyStart }, signal);
