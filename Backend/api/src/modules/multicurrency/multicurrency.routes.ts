import {
  fxAsOfQuery,
  fxDocumentBody,
  fxDocumentDetail,
  fxDocumentListQuery,
  fxDocumentView,
  fxExports,
  fxGains,
  fxOutstanding,
  fxPeriodQuery,
  fxRateBody,
  fxRateListQuery,
  fxRateOn,
  fxRateOnQuery,
  fxRateView,
  fxReasonBody,
  fxRevaluationBody,
  fxRevaluationList,
  fxSettlementBody,
  fxSettlementParams,
  fxShippingBody,
  lutBody,
  lutList,
  paginated,
  recordIdParams,
} from '@books/shared';
import { z } from 'zod';

import * as controller from './multicurrency.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

const removed = z.object({ removed: z.literal(true) });

/** Foreign currency, under `/api/v1/multicurrency`. Every route needs the company switch and names its permission literally. */
export const multicurrencyRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['multicurrency'];
  const preValidation = controller.guard;
  const params = recordIdParams;

  app.get('/multicurrency/rates', { config: { requiredPermission: 'multicurrency.view' }, preValidation, schema: { tags, querystring: fxRateListQuery, response: { 200: paginated(fxRateView) } } }, controller.listRates);
  app.get('/multicurrency/rates/on', { config: { requiredPermission: 'multicurrency.view' }, preValidation, schema: { tags, querystring: fxRateOnQuery, response: { 200: fxRateOn } } }, controller.rateOn);
  app.put('/multicurrency/rates', { config: { requiredPermission: 'multicurrency.create' }, preValidation, schema: { tags, body: fxRateBody, response: { 200: fxRateView } } }, controller.saveRate);
  app.post('/multicurrency/rates/:id/remove', { config: { requiredPermission: 'multicurrency.delete' }, preValidation, schema: { tags, params, response: { 200: removed } } }, controller.removeRate);
  app.get('/multicurrency/luts', { config: { requiredPermission: 'multicurrency.view' }, preValidation, schema: { tags, response: { 200: lutList } } }, controller.listLuts);
  app.post('/multicurrency/luts', { config: { requiredPermission: 'multicurrency.edit' }, preValidation, schema: { tags, body: lutBody, response: { 201: lutList } } }, controller.saveLut);
  app.post('/multicurrency/luts/:id/remove', { config: { requiredPermission: 'multicurrency.delete' }, preValidation, schema: { tags, params, response: { 200: lutList } } }, controller.removeLut);
  app.get('/multicurrency/documents', { config: { requiredPermission: 'multicurrency.view' }, preValidation, schema: { tags, querystring: fxDocumentListQuery, response: { 200: paginated(fxDocumentView) } } }, controller.listDocuments);
  app.post('/multicurrency/documents', { config: { requiredPermission: 'multicurrency.create' }, preValidation, schema: { tags, body: fxDocumentBody, response: { 201: fxDocumentDetail } } }, controller.createDocument);
  app.get('/multicurrency/documents/:id', { config: { requiredPermission: 'multicurrency.view' }, preValidation, schema: { tags, params, response: { 200: fxDocumentDetail } } }, controller.getDocument);
  app.put('/multicurrency/documents/:id/shipping', { config: { requiredPermission: 'multicurrency.edit' }, preValidation, schema: { tags, params, body: fxShippingBody, response: { 200: fxDocumentDetail } } }, controller.saveShipping);
  app.post('/multicurrency/documents/:id/undo', { config: { requiredPermission: 'multicurrency.delete' }, preValidation, schema: { tags, params, body: fxReasonBody, response: { 200: fxDocumentDetail } } }, controller.undoDocument);
  app.post('/multicurrency/documents/:id/settlements', { config: { requiredPermission: 'multicurrency.create' }, preValidation, schema: { tags, params, body: fxSettlementBody, response: { 201: fxDocumentDetail } } }, controller.settle);
  app.post('/multicurrency/documents/:id/settlements/:settlementId/undo', { config: { requiredPermission: 'multicurrency.delete' }, preValidation, schema: { tags, params: fxSettlementParams, body: fxReasonBody, response: { 200: fxDocumentDetail } } }, controller.undoSettlement);
  app.get('/multicurrency/outstanding', { config: { requiredPermission: 'multicurrency.view' }, preValidation, schema: { tags, querystring: fxAsOfQuery, response: { 200: fxOutstanding } } }, controller.outstanding);
  app.get('/multicurrency/revaluations', { config: { requiredPermission: 'multicurrency.view' }, preValidation, schema: { tags, response: { 200: fxRevaluationList } } }, controller.listRevaluations);
  app.post('/multicurrency/revaluations', { config: { requiredPermission: 'multicurrency.approve' }, preValidation, schema: { tags, body: fxRevaluationBody, response: { 201: fxRevaluationList } } }, controller.revalue);
  app.post('/multicurrency/revaluations/:id/undo', { config: { requiredPermission: 'multicurrency.approve' }, preValidation, schema: { tags, params, body: fxReasonBody, response: { 200: fxRevaluationList } } }, controller.undoRevaluation);
  app.get('/multicurrency/gains', { config: { requiredPermission: 'multicurrency.export' }, preValidation, schema: { tags, querystring: fxPeriodQuery, response: { 200: fxGains } } }, controller.gains);
  app.get('/multicurrency/exports', { config: { requiredPermission: 'multicurrency.export' }, preValidation, schema: { tags, querystring: fxPeriodQuery, response: { 200: fxExports } } }, controller.exportRegister);
};
