import type { AddGstRuleBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as rules from './gst.rules.service.js';
import type { GstPlatformCtx } from './gst.types.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';

/** Platform-scope callers only (T-1901 D8): a company or partner scope holding `settings.view` gets 403. */
function platformCtx(request: FastifyRequest): GstPlatformCtx {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.scopeType !== 'platform') throw new AppError('TENANCY_SCOPE_FORBIDDEN');
  return { client: request.pg, actor: { userId: request.auth.userId, ip: request.ip, requestId: request.id } };
}

export async function getRules(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await rules.listRules(platformCtx(request).client));
}

export async function postRule(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.CREATED).send(await rules.addRule(platformCtx(request), request.body as AddGstRuleBody));
}

export async function getUqcCodes(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send({ items: await rules.listUqcCodes(platformCtx(request).client) });
}
