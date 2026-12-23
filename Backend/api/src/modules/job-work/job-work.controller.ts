import type { JobFinishBody, JobGoodsBody, JobOrderBody, JobOrderListQuery, JobOrderUpdateBody, JobOutQuery, JobRegisterQuery, ProductionUndoBody, ReasonBody, VersionBody } from '@books/shared';

import * as service from './job-work.service.js';
import { HTTP_STATUS } from '../../common/http.js';
import { action, featureGuard } from '../../common/module-kit.js';

/** HTTP translation for job work. No business rule lives here. */
interface Id {
  id: string;
}
export const guard = featureGuard('job_work');

export const listOrders = action<unknown, JobOrderListQuery>((ctx, { query }) => service.listOrders(ctx, query));
export const getOrder = action<Id>((ctx, { params }) => service.getOrder(ctx, params.id));
export const createOrder = action<unknown, unknown, JobOrderBody>((ctx, { body }) => service.saveOrder(ctx, null, body), HTTP_STATUS.CREATED);
export const updateOrder = action<Id, unknown, JobOrderUpdateBody>((ctx, { params, body }) => service.saveOrder(ctx, params.id, body));
export const cancelOrder = action<Id, unknown, ReasonBody>((ctx, { params, body }) => service.cancelOrder(ctx, params.id, body));
export const closeOrder = action<Id, unknown, VersionBody>((ctx, { params, body }) => service.closeOrder(ctx, params.id, body));
export const moveGoods = action<Id, unknown, JobGoodsBody>((ctx, { params, body }) => service.moveGoods(ctx, params.id, body));
export const finish = action<Id, unknown, JobFinishBody>((ctx, { params, body }) => service.finish(ctx, params.id, body));
export const undoMove = action<Id, unknown, ProductionUndoBody>((ctx, { params, body }) => service.undoMove(ctx, params.id, body));
export const getChallan = action<Id>((ctx, { params }) => service.getChallan(ctx, params.id));
export const listOut = action<unknown, JobOutQuery>((ctx, { query }) => service.listOut(ctx, query));
export const register = action<unknown, JobRegisterQuery>((ctx, { query }) => service.register(ctx, query));
