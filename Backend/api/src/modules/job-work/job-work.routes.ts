import {
  jobChallan,
  jobFinishBody,
  jobGoodsBody,
  jobOrderBody,
  jobOrderDetail,
  jobOrderListQuery,
  jobOrderUpdateBody,
  jobOrderView,
  jobOutList,
  jobOutQuery,
  jobRegister,
  jobRegisterQuery,
  paginated,
  productionUndoBody,
  reasonBody,
  recordIdParams,
  versionBody,
} from '@books/shared';

import * as controller from './job-work.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** Job work, under `/api/v1/job-work`. It has its own company switch and uses the manufacturing permissions. */
export const jobWorkRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['job-work'];
  const preValidation = controller.guard;
  const params = recordIdParams;
  const order = { 200: jobOrderDetail };

  app.get('/job-work/orders', { config: { requiredPermission: 'manufacturing.view' }, preValidation, schema: { tags, querystring: jobOrderListQuery, response: { 200: paginated(jobOrderView) } } }, controller.listOrders);
  app.post('/job-work/orders', { config: { requiredPermission: 'manufacturing.create' }, preValidation, schema: { tags, body: jobOrderBody, response: { 201: jobOrderDetail } } }, controller.createOrder);
  app.get('/job-work/orders/:id', { config: { requiredPermission: 'manufacturing.view' }, preValidation, schema: { tags, params, response: order } }, controller.getOrder);
  app.put('/job-work/orders/:id', { config: { requiredPermission: 'manufacturing.edit' }, preValidation, schema: { tags, params, body: jobOrderUpdateBody, response: order } }, controller.updateOrder);
  app.post('/job-work/orders/:id/cancel', { config: { requiredPermission: 'manufacturing.edit' }, preValidation, schema: { tags, params, body: reasonBody, response: order } }, controller.cancelOrder);
  app.post('/job-work/orders/:id/close', { config: { requiredPermission: 'manufacturing.edit' }, preValidation, schema: { tags, params, body: versionBody, response: order } }, controller.closeOrder);
  app.post('/job-work/orders/:id/goods', { config: { requiredPermission: 'manufacturing.edit' }, preValidation, schema: { tags, params, body: jobGoodsBody, response: order } }, controller.moveGoods);
  app.post('/job-work/orders/:id/finish', { config: { requiredPermission: 'manufacturing.edit' }, preValidation, schema: { tags, params, body: jobFinishBody, response: order } }, controller.finish);
  app.post('/job-work/moves/:id/undo', { config: { requiredPermission: 'manufacturing.delete' }, preValidation, schema: { tags, params, body: productionUndoBody, response: order } }, controller.undoMove);
  app.get('/job-work/moves/:id/challan', { config: { requiredPermission: 'manufacturing.view' }, preValidation, schema: { tags, params, response: { 200: jobChallan } } }, controller.getChallan);
  app.get('/job-work/out', { config: { requiredPermission: 'manufacturing.view' }, preValidation, schema: { tags, querystring: jobOutQuery, response: { 200: jobOutList } } }, controller.listOut);
  app.get('/job-work/register', { config: { requiredPermission: 'manufacturing.view' }, preValidation, schema: { tags, querystring: jobRegisterQuery, response: { 200: jobRegister } } }, controller.register);
};
