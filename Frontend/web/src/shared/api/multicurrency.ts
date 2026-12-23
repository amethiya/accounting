import { fxDocumentDetail, fxDocumentView, fxExports, fxGains, fxOutstanding, fxRateOn, fxRateView, fxRevaluationList, lutList, paginated } from '@books/shared';
import type { FxDocumentBody, FxPeriodQuery, FxRateBody, FxRevaluationBody, FxSettlementBody, FxShippingBody, LutBody } from '@books/shared';
import { z } from 'zod';

import { moduleGet, moduleSend } from './module-client.js';

interface Paged {
  page: number;
  pageSize: number;
  search?: string | undefined;
}
const base = '/multicurrency';
export const listFxRates = (query: Paged & { currency: string }, signal?: AbortSignal) => moduleGet(`${base}/rates`, paginated(fxRateView), query, signal);
export const getFxRateOn = (currency: string, onDate: string, signal?: AbortSignal) => moduleGet(`${base}/rates/on`, fxRateOn, { currency, onDate }, signal);
export const saveFxRate = (body: FxRateBody) => moduleSend('PUT', `${base}/rates`, fxRateView, body);
export const removeFxRate = (id: string) => moduleSend('POST', `${base}/rates/${id}/remove`, z.object({ removed: z.literal(true) }));
export const listLuts = (signal?: AbortSignal) => moduleGet(`${base}/luts`, lutList, {}, signal);
export const saveLut = (body: LutBody) => moduleSend('POST', `${base}/luts`, lutList, body);
export const removeLut = (id: string) => moduleSend('POST', `${base}/luts/${id}/remove`, lutList);
export const listFxDocuments = (query: Paged & { kind: string }, signal?: AbortSignal) => moduleGet(`${base}/documents`, paginated(fxDocumentView), query, signal);
export const getFxDocument = (id: string, signal?: AbortSignal) => moduleGet(`${base}/documents/${id}`, fxDocumentDetail, {}, signal);
export const createFxDocument = (body: FxDocumentBody) => moduleSend('POST', `${base}/documents`, fxDocumentDetail, body);
export const saveFxShipping = (id: string, body: FxShippingBody) => moduleSend('PUT', `${base}/documents/${id}/shipping`, fxDocumentDetail, body);
export const undoFxDocument = (id: string, reason: string) => moduleSend('POST', `${base}/documents/${id}/undo`, fxDocumentDetail, { reason });
export const settleFxDocument = (id: string, body: FxSettlementBody) => moduleSend('POST', `${base}/documents/${id}/settlements`, fxDocumentDetail, body);
export const undoFxSettlement = (id: string, settlementId: string, reason: string) => moduleSend('POST', `${base}/documents/${id}/settlements/${settlementId}/undo`, fxDocumentDetail, { reason });
export const getFxOutstanding = (asOf: string, signal?: AbortSignal) => moduleGet(`${base}/outstanding`, fxOutstanding, { asOf }, signal);
export const listFxRevaluations = (signal?: AbortSignal) => moduleGet(`${base}/revaluations`, fxRevaluationList, {}, signal);
export const writeFxRevaluation = (body: FxRevaluationBody) => moduleSend('POST', `${base}/revaluations`, fxRevaluationList, body);
export const undoFxRevaluation = (id: string, reason: string) => moduleSend('POST', `${base}/revaluations/${id}/undo`, fxRevaluationList, { reason });
export const getFxGains = (query: FxPeriodQuery, signal?: AbortSignal) => moduleGet(`${base}/gains`, fxGains, query, signal);
export const getFxExports = (query: FxPeriodQuery, signal?: AbortSignal) => moduleGet(`${base}/exports`, fxExports, query, signal);
