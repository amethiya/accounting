import type { FastifyReply, FastifyRequest } from 'fastify';

import * as inventoryItems from './inventory.items.service.js';
import type { CreateStockItemBody, UpdateStockItemBody } from './inventory.items.service.js';
import { HTTP_STATUS } from '../../common/http.js';
import { actorFrom, requireCompanyScope } from '../masters/masters.controller.js';
import { assertItemRateWriteAllowed, presentItemForRequest } from '../masters/masters.items.controller.js';

export async function companyGuard(request: FastifyRequest): Promise<void> {
  requireCompanyScope(request);
}

export async function createItem(request: FastifyRequest, reply: FastifyReply) {
  const ctx = requireCompanyScope(request);
  await assertItemRateWriteAllowed(request, request.body);
  const row = await inventoryItems.createStockItem(ctx.pg, ctx.companyId, request.body as CreateStockItemBody, actorFrom(request));
  return reply.status(HTTP_STATUS.CREATED).send(await presentItemForRequest(request, row));
}

export async function updateItem(request: FastifyRequest, reply: FastifyReply) {
  const ctx = requireCompanyScope(request);
  const { id } = request.params as { id: string };
  await assertItemRateWriteAllowed(request, request.body);
  const row = await inventoryItems.updateStockItem(ctx.pg, ctx.companyId, id, request.body as UpdateStockItemBody, actorFrom(request));
  return reply.status(HTTP_STATUS.OK).send(await presentItemForRequest(request, row));
}
