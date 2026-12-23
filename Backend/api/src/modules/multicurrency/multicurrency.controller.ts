import type { FxAsOfQuery, FxDocumentBody, FxDocumentListQuery, FxPeriodQuery, FxRateBody, FxRateListQuery, FxRateOnQuery, FxReasonBody, FxRevaluationBody, FxSettlementBody, FxShippingBody, LutBody } from '@books/shared';

import * as service from './multicurrency.service.js';
import { HTTP_STATUS } from '../../common/http.js';
import { action, featureGuard } from '../../common/module-kit.js';

/** HTTP translation for foreign currency. No business rule lives here. */
interface Id {
  id: string;
}
export const guard = featureGuard('multi_currency');

export const listRates = action<unknown, FxRateListQuery>((ctx, { query }) => service.listRates(ctx, query));
export const rateOn = action<unknown, FxRateOnQuery>((ctx, { query }) => service.rateOn(ctx, query));
export const saveRate = action<unknown, unknown, FxRateBody>((ctx, { body }) => service.saveRate(ctx, body));
export const removeRate = action<Id>((ctx, { params }) => service.removeRate(ctx, params.id));
export const listLuts = action((ctx) => service.listLuts(ctx));
export const saveLut = action<unknown, unknown, LutBody>((ctx, { body }) => service.saveLut(ctx, body), HTTP_STATUS.CREATED);
export const removeLut = action<Id>((ctx, { params }) => service.removeLut(ctx, params.id));
export const listDocuments = action<unknown, FxDocumentListQuery>((ctx, { query }) => service.listDocuments(ctx, query));
export const getDocument = action<Id>((ctx, { params }) => service.getDocument(ctx, params.id));
export const createDocument = action<unknown, unknown, FxDocumentBody>((ctx, { body }) => service.createDocument(ctx, body), HTTP_STATUS.CREATED);
export const saveShipping = action<Id, unknown, FxShippingBody>((ctx, { params, body }) => service.saveShipping(ctx, params.id, body));
export const undoDocument = action<Id, unknown, FxReasonBody>((ctx, { params, body }) => service.undoDocument(ctx, params.id, body.reason));
export const settle = action<Id, unknown, FxSettlementBody>((ctx, { params, body }) => service.settleDocument(ctx, params.id, body), HTTP_STATUS.CREATED);
export const undoSettlement = action<Id & { settlementId: string }, unknown, FxReasonBody>((ctx, { params, body }) => service.undoSettlement(ctx, params.id, params.settlementId, body.reason));
export const outstanding = action<unknown, FxAsOfQuery>((ctx, { query }) => service.getOutstanding(ctx, query.asOf));
export const listRevaluations = action((ctx) => service.listRevaluations(ctx));
export const revalue = action<unknown, unknown, FxRevaluationBody>((ctx, { body }) => service.revalueBooks(ctx, body), HTTP_STATUS.CREATED);
export const undoRevaluation = action<Id, unknown, FxReasonBody>((ctx, { params, body }) => service.undoRevaluation(ctx, params.id, body.reason));
export const gains = action<unknown, FxPeriodQuery>((ctx, { query }) => service.getGains(ctx, query));
export const exportRegister = action<unknown, FxPeriodQuery>((ctx, { query }) => service.getExports(ctx, query));
