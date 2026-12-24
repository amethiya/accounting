import { lotChoices, lotDetail, lotSummary, lotView, paginated, withoutLotList } from '@books/shared';
import type { AssignLotsBody, LotChoicesQuery, LotListQuery, LotUpdateBody } from '@books/shared';

import { moduleGet, moduleSend } from './module-client.js';

const base = '/inventory/lots';
export const listLots = (query: Partial<LotListQuery>, signal?: AbortSignal) => moduleGet(base, paginated(lotView), query, signal);
export const getLotSummary = (days: number, signal?: AbortSignal) => moduleGet(`${base}/summary`, lotSummary, { days }, signal);
export const getLot = (id: string, signal?: AbortSignal) => moduleGet(`${base}/${id}`, lotDetail, {}, signal);
export const updateLot = (id: string, body: LotUpdateBody) => moduleSend('PATCH', `${base}/${id}`, lotDetail, body);
export const getLotChoices = (query: LotChoicesQuery, signal?: AbortSignal, companyId?: string) => moduleGet(`${base}/choices`, lotChoices, query, signal, companyId ? { kind: 'company', companyId } : undefined);
export const listStockWithoutLot = (signal?: AbortSignal) => moduleGet(`${base}/without`, withoutLotList, {}, signal);
export const assignLots = (body: AssignLotsBody) => moduleSend('POST', `${base}/assign`, lotChoices, body);
