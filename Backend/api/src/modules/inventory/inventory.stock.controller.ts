import type { ItemLedgerQuery, LowStockQuery, SetItemValuationMethodBody, SetValuationMethodBody, StockByGodownQuery, StockSpeedQuery, StockSummaryQuery, StockValuationQuery } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { inventoryCtx } from './inventory.godowns.controller.js';
import * as stock from './inventory.stock.service.js';
import { callerPermissions } from '../../common/caller-permissions.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import { canSeeCost } from '../../common/value-visibility.js';

/**
 * HTTP translation for the stock reads and the valuation-method screens (T-1203). Decides
 * `valuesVisible` (cost and value fields need `accounting.view`, T-1201 D14, resolved against
 * the admitting assignment) and passes it down; the services never look at permissions.
 */
export { companyGuard } from './inventory.godowns.controller.js';

const valuesVisibleTo = async (request: FastifyRequest): Promise<boolean> => canSeeCost(await callerPermissions(request));

export async function summary(request: FastifyRequest, reply: FastifyReply) {
  return reply.status(HTTP_STATUS.OK).send(await stock.stockSummary(inventoryCtx(request), request.query as StockSummaryQuery, await valuesVisibleTo(request)));
}

export async function byGodown(request: FastifyRequest, reply: FastifyReply) {
  return reply.status(HTTP_STATUS.OK).send(await stock.stockByGodown(inventoryCtx(request), request.query as StockByGodownQuery, await valuesVisibleTo(request)));
}

export async function ledger(request: FastifyRequest, reply: FastifyReply) {
  const { itemId } = request.params as { itemId: string };
  return reply
    .status(HTTP_STATUS.OK)
    .send(await stock.itemLedgerPage(inventoryCtx(request), itemId, request.query as ItemLedgerQuery, await valuesVisibleTo(request)));
}

export async function inventorySummary(request: FastifyRequest, reply: FastifyReply) {
  return reply.status(HTTP_STATUS.OK).send(await stock.inventorySummary(inventoryCtx(request)));
}

export async function valuationMethods(request: FastifyRequest, reply: FastifyReply) {
  return reply.status(HTTP_STATUS.OK).send(await stock.valuationMethodsView(inventoryCtx(request)));
}

export async function itemValuationMethods(request: FastifyRequest, reply: FastifyReply) {
  const { itemId } = request.params as { itemId: string };
  return reply.status(HTTP_STATUS.OK).send(await stock.itemValuationMethodsView(inventoryCtx(request), itemId));
}

export async function setItemValuationMethod(request: FastifyRequest, reply: FastifyReply) {
  if (!(await callerPermissions(request)).has('inventory.view')) throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'inventory.view' });
  const { itemId, financialYearId } = request.params as { itemId: string; financialYearId: string };
  return reply.status(HTTP_STATUS.OK).send(await stock.setItemValuationMethodView(inventoryCtx(request), itemId, financialYearId, request.body as SetItemValuationMethodBody));
}

/** The route's key is `settings.edit` (Q-INV-13 A); the module key `inventory.view` is the second one, fail-closed. */
export async function setValuationMethod(request: FastifyRequest, reply: FastifyReply) {
  if (!(await callerPermissions(request)).has('inventory.view')) throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'inventory.view' });
  const { financialYearId } = request.params as { financialYearId: string };
  return reply
    .status(HTTP_STATUS.OK)
    .send(await stock.setValuationMethodView(inventoryCtx(request), financialYearId, request.body as SetValuationMethodBody));
}

/** T-1708 D2: route key `inventory.view`; every column is a value, so `accounting.view` too, fail-closed. */
export async function valuationReport(request: FastifyRequest, reply: FastifyReply) {
  if (!canSeeCost(await callerPermissions(request))) throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'accounting.view' });
  return reply.status(HTTP_STATUS.OK).send(await stock.stockValuationReport(inventoryCtx(request), request.query as StockValuationQuery));
}

export async function lowStockReport(request: FastifyRequest, reply: FastifyReply) {
  return reply.status(HTTP_STATUS.OK).send(await stock.lowStockReport(inventoryCtx(request), request.query as LowStockQuery));
}

export async function speedReport(request: FastifyRequest, reply: FastifyReply) {
  return reply.status(HTTP_STATUS.OK).send(await stock.stockSpeedReport(inventoryCtx(request), request.query as StockSpeedQuery));
}
