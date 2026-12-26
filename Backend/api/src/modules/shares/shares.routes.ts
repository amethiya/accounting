import {
  paginated,
  reasonBody,
  recordIdParams,
  scripBody,
  scripListQuery,
  scripPriceBody,
  scripUpdateBody,
  scripView,
  shareGains,
  shareGainsQuery,
  shareHoldings,
  shareHoldingsQuery,
  shareTradeBody,
  shareTradeQuery,
  shareTradeView,
} from '@books/shared';

import * as controller from './shares.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** Share accounts, under `/api/v1/shares`. Every route needs the company switch and names its permission literally. */
export const sharesRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['shares'];
  const preValidation = controller.guard;
  const params = recordIdParams;

  app.get('/shares/scrips', { config: { requiredPermission: 'accounting.view' }, preValidation, schema: { tags, querystring: scripListQuery, response: { 200: paginated(scripView) } } }, controller.listScrips);
  app.post('/shares/scrips', { config: { requiredPermission: 'accounting.create' }, preValidation, schema: { tags, body: scripBody, response: { 201: scripView } } }, controller.createScrip);
  app.put('/shares/scrips/:id', { config: { requiredPermission: 'accounting.edit' }, preValidation, schema: { tags, params, body: scripUpdateBody, response: { 200: scripView } } }, controller.updateScrip);
  app.put('/shares/scrips/:id/price', { config: { requiredPermission: 'accounting.edit' }, preValidation, schema: { tags, params, body: scripPriceBody, response: { 200: scripView } } }, controller.setPrice);
  app.get('/shares/trades', { config: { requiredPermission: 'accounting.view' }, preValidation, schema: { tags, querystring: shareTradeQuery, response: { 200: paginated(shareTradeView) } } }, controller.listTrades);
  app.post('/shares/trades', { config: { requiredPermission: 'accounting.approve' }, preValidation, schema: { tags, body: shareTradeBody, response: { 201: shareTradeView } } }, controller.createTrade);
  app.post('/shares/trades/:id/undo', { config: { requiredPermission: 'accounting.delete' }, preValidation, schema: { tags, params, body: reasonBody, response: { 200: shareTradeView } } }, controller.undoTrade);
  app.get('/shares/holdings', { config: { requiredPermission: 'accounting.view' }, preValidation, schema: { tags, querystring: shareHoldingsQuery, response: { 200: shareHoldings } } }, controller.holdings);
  // Profit: the service also asks for PROFIT_FIGURE_KEYS, which a data-entry role lacks.
  app.get('/shares/gains', { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: shareGainsQuery, response: { 200: shareGains } } }, controller.gains);
};
