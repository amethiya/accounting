import type { CreateGodownBody, GodownStatusBody, ListGodownsQuery, UpdateGodownBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as godowns from './inventory.godowns.service.js';
import type { InventoryCtx } from './inventory.types.js';
import { callerPermissions } from '../../common/caller-permissions.js';
import { HTTP_STATUS } from '../../common/http.js';
import { canSeeCost } from '../../common/value-visibility.js';
import { requireCompanyScope } from '../masters/masters.controller.js';

/**
 * HTTP translation for godowns (T-1203). No business rule lives here; the one decision taken is
 * whether the caller may see the godown's stock value (T-1201 D14, the admitting assignment).
 */
export async function companyGuard(request: FastifyRequest): Promise<void> {
  requireCompanyScope(request);
}

export function inventoryCtx(request: FastifyRequest): InventoryCtx {
  const rc = requireCompanyScope(request);
  return { client: rc.pg, companyId: rc.companyId, actor: { userId: rc.auth.userId, ip: request.ip, requestId: request.id } };
}

export async function list(request: FastifyRequest, reply: FastifyReply) {
  return reply.status(HTTP_STATUS.OK).send(await godowns.listGodowns(inventoryCtx(request), request.query as ListGodownsQuery));
}

export async function get(request: FastifyRequest, reply: FastifyReply) {
  const { id } = request.params as { id: string };
  const valuesVisible = canSeeCost(await callerPermissions(request));
  return reply.status(HTTP_STATUS.OK).send(await godowns.getGodown(inventoryCtx(request), id, valuesVisible));
}

export async function create(request: FastifyRequest, reply: FastifyReply) {
  return reply.status(HTTP_STATUS.CREATED).send(await godowns.createGodown(inventoryCtx(request), request.body as CreateGodownBody));
}

export async function update(request: FastifyRequest, reply: FastifyReply) {
  const { id } = request.params as { id: string };
  return reply.status(HTTP_STATUS.OK).send(await godowns.updateGodown(inventoryCtx(request), id, request.body as UpdateGodownBody));
}

export async function setStatus(request: FastifyRequest, reply: FastifyReply) {
  const { id } = request.params as { id: string };
  const { status } = request.body as GodownStatusBody;
  return reply.status(HTTP_STATUS.OK).send(await godowns.setGodownStatus(inventoryCtx(request), id, status));
}

export async function makeDefault(request: FastifyRequest, reply: FastifyReply) {
  const { id } = request.params as { id: string };
  return reply.status(HTTP_STATUS.OK).send(await godowns.makeDefault(inventoryCtx(request), id));
}
