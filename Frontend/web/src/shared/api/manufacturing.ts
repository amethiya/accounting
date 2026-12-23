import { paginated, productionReport, recipeDetail, recipeView, workOrderDetail, workOrderView } from '@books/shared';
import type { FinishBody, MaterialMoveBody, ProductionReportQuery, ReasonBody, RecipeBody, RecipeUpdateBody, WorkOrderBody, WorkOrderUpdateBody } from '@books/shared';

import { moduleGet, moduleSend } from './module-client.js';

interface Paged {
  page: number;
  pageSize: number;
  search?: string | undefined;
}
const base = '/manufacturing';
export const listRecipes = (query: Paged, signal?: AbortSignal) => moduleGet(`${base}/recipes`, paginated(recipeView), query, signal);
export const getRecipe = (id: string, signal?: AbortSignal) => moduleGet(`${base}/recipes/${id}`, recipeDetail, {}, signal);
export const createRecipe = (body: RecipeBody) => moduleSend('POST', `${base}/recipes`, recipeDetail, body);
export const updateRecipe = (id: string, body: RecipeUpdateBody) => moduleSend('PUT', `${base}/recipes/${id}`, recipeDetail, body);
export const listWorkOrders = (query: Paged & { status: string }, signal?: AbortSignal) => moduleGet(`${base}/orders`, paginated(workOrderView), query, signal);
export const getWorkOrder = (id: string, signal?: AbortSignal) => moduleGet(`${base}/orders/${id}`, workOrderDetail, {}, signal);
export const createWorkOrder = (body: WorkOrderBody) => moduleSend('POST', `${base}/orders`, workOrderDetail, body);
export const updateWorkOrder = (id: string, body: WorkOrderUpdateBody) => moduleSend('PUT', `${base}/orders/${id}`, workOrderDetail, body);
export const cancelWorkOrder = (id: string, body: ReasonBody) => moduleSend('POST', `${base}/orders/${id}/cancel`, workOrderDetail, body);
export const moveMaterials = (id: string, body: MaterialMoveBody) => moduleSend('POST', `${base}/orders/${id}/materials`, workOrderDetail, body);
export const finishGoods = (id: string, body: FinishBody) => moduleSend('POST', `${base}/orders/${id}/finish`, workOrderDetail, body);
export const undoProductionMove = (moveId: string, reason: string) => moduleSend('POST', `${base}/moves/${moveId}/undo`, workOrderDetail, { reason });
export const getProductionReport = (query: ProductionReportQuery, signal?: AbortSignal) => moduleGet(`${base}/report`, productionReport, query, signal);
