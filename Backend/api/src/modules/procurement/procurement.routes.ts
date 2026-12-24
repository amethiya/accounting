import {
  billMatchAcceptBody,
  billMatchQuery,
  billMatchView,
  goodsReceiptBody,
  goodsReceiptDetail,
  goodsReceiptListQuery,
  goodsReceiptView,
  openOrderQuery,
  openOrderView,
  paginated,
  procurementSettingsBody,
  reasonBody,
  receivableOrder,
  recordIdParams,
  requisitionBody,
  requisitionDecisionBody,
  requisitionDetail,
  requisitionListQuery,
  requisitionOrderBody,
  requisitionUpdateBody,
  requisitionView,
  supplierScoreQuery,
  supplierScoreRow,
  versionBody,
} from '@books/shared';
import { z } from 'zod';

import * as controller from './procurement.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** Procurement, under `/api/v1/procurement`. Every route needs the company switch and names its permission literally. */
export const procurementRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['procurement'];
  const preValidation = controller.guard;
  const params = recordIdParams;

  app.get('/procurement/requisitions', { config: { requiredPermission: 'procurement.view' }, preValidation, schema: { tags, querystring: requisitionListQuery, response: { 200: paginated(requisitionView) } } }, controller.listRequisitions);
  app.post('/procurement/requisitions', { config: { requiredPermission: 'procurement.create' }, preValidation, schema: { tags, body: requisitionBody, response: { 201: requisitionDetail } } }, controller.createRequisition);
  app.get('/procurement/requisitions/:id', { config: { requiredPermission: 'procurement.view' }, preValidation, schema: { tags, params, response: { 200: requisitionDetail } } }, controller.getRequisition);
  app.put('/procurement/requisitions/:id', { config: { requiredPermission: 'procurement.edit' }, preValidation, schema: { tags, params, body: requisitionUpdateBody, response: { 200: requisitionDetail } } }, controller.updateRequisition);
  app.post('/procurement/requisitions/:id/submit', { config: { requiredPermission: 'procurement.create' }, preValidation, schema: { tags, params, body: versionBody, response: { 200: requisitionDetail } } }, controller.submitRequisition);
  app.post('/procurement/requisitions/:id/decision', { config: { requiredPermission: 'procurement.approve' }, preValidation, schema: { tags, params, body: requisitionDecisionBody, response: { 200: requisitionDetail } } }, controller.decideRequisition);
  app.post('/procurement/requisitions/:id/cancel', { config: { requiredPermission: 'procurement.edit' }, preValidation, schema: { tags, params, body: reasonBody, response: { 200: requisitionDetail } } }, controller.cancelRequisition);
  app.post('/procurement/requisitions/:id/order', { config: { requiredPermission: 'procurement.edit' }, preValidation, schema: { tags, params, body: requisitionOrderBody, response: { 201: recordIdParams } } }, controller.orderRequisition);

  app.get('/procurement/orders', { config: { requiredPermission: 'procurement.view' }, preValidation, schema: { tags, querystring: openOrderQuery, response: { 200: paginated(openOrderView) } } }, controller.listOpenOrders);
  app.get('/procurement/orders/:id', { config: { requiredPermission: 'procurement.view' }, preValidation, schema: { tags, params, response: { 200: receivableOrder } } }, controller.getOrder);
  app.post('/procurement/orders/:id/bill', { config: { requiredPermission: 'procurement.create' }, preValidation, schema: { tags, params, response: { 201: recordIdParams } } }, controller.billReceived);

  app.get('/procurement/receipts', { config: { requiredPermission: 'procurement.view' }, preValidation, schema: { tags, querystring: goodsReceiptListQuery, response: { 200: paginated(goodsReceiptView) } } }, controller.listReceipts);
  app.post('/procurement/receipts', { config: { requiredPermission: 'procurement.create' }, preValidation, schema: { tags, body: goodsReceiptBody, response: { 201: goodsReceiptDetail } } }, controller.receiveGoods);
  app.get('/procurement/receipts/:id', { config: { requiredPermission: 'procurement.view' }, preValidation, schema: { tags, params, response: { 200: goodsReceiptDetail } } }, controller.getReceipt);
  app.post('/procurement/receipts/:id/void', { config: { requiredPermission: 'procurement.delete' }, preValidation, schema: { tags, params, body: reasonBody, response: { 200: goodsReceiptDetail } } }, controller.voidReceipt);

  app.get('/procurement/bills', { config: { requiredPermission: 'procurement.view' }, preValidation, schema: { tags, querystring: billMatchQuery, response: { 200: paginated(billMatchView) } } }, controller.listMatches);
  app.post('/procurement/bills/:id/accept', { config: { requiredPermission: 'procurement.approve' }, preValidation, schema: { tags, params, body: billMatchAcceptBody, response: { 200: billMatchView } } }, controller.acceptDifference);
  app.get('/procurement/suppliers', { config: { requiredPermission: 'procurement.view' }, preValidation, schema: { tags, querystring: supplierScoreQuery, response: { 200: z.object({ data: z.array(supplierScoreRow) }) } } }, controller.supplierScores);
  app.get('/procurement/settings', { config: { requiredPermission: 'procurement.view' }, preValidation, schema: { tags, response: { 200: procurementSettingsBody } } }, controller.getSettings);
  app.put('/procurement/settings', { config: { requiredPermission: 'procurement.approve' }, preValidation, schema: { tags, body: procurementSettingsBody, response: { 200: procurementSettingsBody } } }, controller.saveSettings);
};
