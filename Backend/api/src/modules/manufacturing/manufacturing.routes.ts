import {
  finishBody,
  materialMoveBody,
  paginated,
  productionReport,
  productionReportQuery,
  productionUndoBody,
  reasonBody,
  recipeBody,
  recipeDetail,
  recipeUpdateBody,
  recipeView,
  recordIdParams,
  recordListQuery,
  workOrderBody,
  workOrderDetail,
  workOrderListQuery,
  workOrderUpdateBody,
  workOrderView,
} from '@books/shared';

import * as controller from './manufacturing.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** Manufacturing, under `/api/v1/manufacturing`. Every route needs the company switch and names its permission literally. */
export const manufacturingRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['manufacturing'];
  const preValidation = controller.guard;
  const params = recordIdParams;
  const order = { 200: workOrderDetail };

  app.get('/manufacturing/recipes', { config: { requiredPermission: 'manufacturing.view' }, preValidation, schema: { tags, querystring: recordListQuery, response: { 200: paginated(recipeView) } } }, controller.listRecipes);
  app.post('/manufacturing/recipes', { config: { requiredPermission: 'manufacturing.create' }, preValidation, schema: { tags, body: recipeBody, response: { 201: recipeDetail } } }, controller.createRecipe);
  app.get('/manufacturing/recipes/:id', { config: { requiredPermission: 'manufacturing.view' }, preValidation, schema: { tags, params, response: { 200: recipeDetail } } }, controller.getRecipe);
  app.put('/manufacturing/recipes/:id', { config: { requiredPermission: 'manufacturing.edit' }, preValidation, schema: { tags, params, body: recipeUpdateBody, response: { 200: recipeDetail } } }, controller.updateRecipe);

  app.get('/manufacturing/orders', { config: { requiredPermission: 'manufacturing.view' }, preValidation, schema: { tags, querystring: workOrderListQuery, response: { 200: paginated(workOrderView) } } }, controller.listOrders);
  app.post('/manufacturing/orders', { config: { requiredPermission: 'manufacturing.create' }, preValidation, schema: { tags, body: workOrderBody, response: { 201: workOrderDetail } } }, controller.createOrder);
  app.get('/manufacturing/orders/:id', { config: { requiredPermission: 'manufacturing.view' }, preValidation, schema: { tags, params, response: order } }, controller.getOrder);
  app.put('/manufacturing/orders/:id', { config: { requiredPermission: 'manufacturing.edit' }, preValidation, schema: { tags, params, body: workOrderUpdateBody, response: order } }, controller.updateOrder);
  app.post('/manufacturing/orders/:id/cancel', { config: { requiredPermission: 'manufacturing.edit' }, preValidation, schema: { tags, params, body: reasonBody, response: order } }, controller.cancelOrder);
  app.post('/manufacturing/orders/:id/materials', { config: { requiredPermission: 'manufacturing.edit' }, preValidation, schema: { tags, params, body: materialMoveBody, response: order } }, controller.moveMaterials);
  app.post('/manufacturing/orders/:id/finish', { config: { requiredPermission: 'manufacturing.edit' }, preValidation, schema: { tags, params, body: finishBody, response: order } }, controller.finish);
  app.post('/manufacturing/moves/:id/undo', { config: { requiredPermission: 'manufacturing.delete' }, preValidation, schema: { tags, params, body: productionUndoBody, response: order } }, controller.undoMove);
  app.get('/manufacturing/report', { config: { requiredPermission: 'manufacturing.view' }, preValidation, schema: { tags, querystring: productionReportQuery, response: { 200: productionReport } } }, controller.report);
};
