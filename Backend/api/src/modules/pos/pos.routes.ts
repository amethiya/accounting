import {
  paginated,
  posCounter,
  posItemList,
  posItemQuery,
  posQuote,
  posQuoteBody,
  posReport,
  posReportQuery,
  posReturnBody,
  posSaleBody,
  posSaleDetail,
  posSaleListQuery,
  posSaleView,
  posSettings,
  posSettingsBody,
  posShiftDetail,
  posShiftListQuery,
  posShiftView,
  posUndoBody,
  posUpiCode,
  posUpiQuery,
  recordIdParams,
  shiftCashBody,
  shiftCloseBody,
  shiftOpenBody,
  shiftSettleBody,
} from '@books/shared';

import * as controller from './pos.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** Shop billing, under `/api/v1/pos`. Every route needs the company switch and names its permission literally. */
export const posRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['pos'];
  const preValidation = controller.guard;
  const params = recordIdParams;

  app.get('/pos/counter', { config: { requiredPermission: 'pos.view' }, preValidation, schema: { tags, response: { 200: posCounter } } }, controller.counter);
  app.get('/pos/settings', { config: { requiredPermission: 'pos.view' }, preValidation, schema: { tags, response: { 200: posSettings } } }, controller.getSettings);
  app.put('/pos/settings', { config: { requiredPermission: 'pos.approve' }, preValidation, schema: { tags, body: posSettingsBody, response: { 200: posSettings } } }, controller.saveSettings);
  app.get('/pos/items', { config: { requiredPermission: 'pos.view' }, preValidation, schema: { tags, querystring: posItemQuery, response: { 200: posItemList } } }, controller.items);
  app.get('/pos/upi-code', { config: { requiredPermission: 'pos.create' }, preValidation, schema: { tags, querystring: posUpiQuery, response: { 200: posUpiCode } } }, controller.upiCode);
  app.post('/pos/quote', { config: { requiredPermission: 'pos.create' }, preValidation, schema: { tags, body: posQuoteBody, response: { 200: posQuote } } }, controller.quote);
  app.get('/pos/sales', { config: { requiredPermission: 'pos.view' }, preValidation, schema: { tags, querystring: posSaleListQuery, response: { 200: paginated(posSaleView) } } }, controller.listSales);
  app.post('/pos/sales', { config: { requiredPermission: 'pos.create' }, preValidation, schema: { tags, body: posSaleBody, response: { 201: posSaleDetail } } }, controller.makeSale);
  app.get('/pos/sales/:id', { config: { requiredPermission: 'pos.view' }, preValidation, schema: { tags, params, response: { 200: posSaleDetail } } }, controller.getSale);
  app.post('/pos/sales/:id/return', { config: { requiredPermission: 'pos.create' }, preValidation, schema: { tags, params, body: posReturnBody, response: { 201: posSaleDetail } } }, controller.returnSale);
  app.post('/pos/sales/:id/undo', { config: { requiredPermission: 'pos.delete' }, preValidation, schema: { tags, params, body: posUndoBody, response: { 200: posSaleDetail } } }, controller.undoSale);
  app.get('/pos/shifts', { config: { requiredPermission: 'pos.view' }, preValidation, schema: { tags, querystring: posShiftListQuery, response: { 200: paginated(posShiftView) } } }, controller.listShifts);
  app.post('/pos/shifts', { config: { requiredPermission: 'pos.create' }, preValidation, schema: { tags, body: shiftOpenBody, response: { 201: posShiftDetail } } }, controller.openShift);
  app.get('/pos/shifts/:id', { config: { requiredPermission: 'pos.view' }, preValidation, schema: { tags, params, response: { 200: posShiftDetail } } }, controller.getShift);
  app.post('/pos/shifts/:id/cash', { config: { requiredPermission: 'pos.edit' }, preValidation, schema: { tags, params, body: shiftCashBody, response: { 200: posShiftDetail } } }, controller.moveCash);
  app.post('/pos/shifts/:id/close', { config: { requiredPermission: 'pos.edit' }, preValidation, schema: { tags, params, body: shiftCloseBody, response: { 200: posShiftDetail } } }, controller.closeShift);
  app.post('/pos/shifts/:id/settle', { config: { requiredPermission: 'pos.approve' }, preValidation, schema: { tags, params, body: shiftSettleBody, response: { 200: posShiftDetail } } }, controller.settleShift);
  app.get('/pos/report', { config: { requiredPermission: 'pos.export' }, preValidation, schema: { tags, querystring: posReportQuery, response: { 200: posReport } } }, controller.report);
};
