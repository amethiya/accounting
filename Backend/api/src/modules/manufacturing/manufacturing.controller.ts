import type { FinishBody, MaterialMoveBody, ProductionReportQuery, ProductionUndoBody, ReasonBody, RecipeBody, RecipeUpdateBody, RecordListQuery, WorkOrderBody, WorkOrderListQuery, WorkOrderUpdateBody } from '@books/shared';

import * as service from './manufacturing.service.js';
import { HTTP_STATUS } from '../../common/http.js';
import { action, featureGuard } from '../../common/module-kit.js';

/** HTTP translation for manufacturing. No business rule lives here. */
interface Id {
  id: string;
}
export const guard = featureGuard('manufacturing');

export const listRecipes = action<unknown, RecordListQuery>((ctx, { query }) => service.listRecipes(ctx, query));
export const getRecipe = action<Id>((ctx, { params }) => service.getRecipe(ctx, params.id));
export const createRecipe = action<unknown, unknown, RecipeBody>((ctx, { body }) => service.saveRecipe(ctx, null, body), HTTP_STATUS.CREATED);
export const updateRecipe = action<Id, unknown, RecipeUpdateBody>((ctx, { params, body }) => service.saveRecipe(ctx, params.id, body));
export const listOrders = action<unknown, WorkOrderListQuery>((ctx, { query }) => service.listOrders(ctx, query));
export const getOrder = action<Id>((ctx, { params }) => service.getOrder(ctx, params.id));
export const createOrder = action<unknown, unknown, WorkOrderBody>((ctx, { body }) => service.saveOrder(ctx, null, body), HTTP_STATUS.CREATED);
export const updateOrder = action<Id, unknown, WorkOrderUpdateBody>((ctx, { params, body }) => service.saveOrder(ctx, params.id, body));
export const cancelOrder = action<Id, unknown, ReasonBody>((ctx, { params, body }) => service.cancelOrder(ctx, params.id, body));
export const moveMaterials = action<Id, unknown, MaterialMoveBody>((ctx, { params, body }) => service.moveMaterials(ctx, params.id, body));
export const finish = action<Id, unknown, FinishBody>((ctx, { params, body }) => service.finish(ctx, params.id, body));
export const undoMove = action<Id, unknown, ProductionUndoBody>((ctx, { params, body }) => service.undoMove(ctx, params.id, body));
export const report = action<unknown, ProductionReportQuery>((ctx, { query }) => service.report(ctx, query));
