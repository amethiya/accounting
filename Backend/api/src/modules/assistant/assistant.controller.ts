import type { AskAssistantBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as service from './assistant.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';

/** HTTP translation only. */
export async function ask(request: FastifyRequest<{ Body: AskAssistantBody }>, reply: FastifyReply): Promise<void> {
  if (!request.auth || !request.pg || !request.tenancy) throw new AppError('AUTH_REQUIRED');
  await reply.status(HTTP_STATUS.OK).send(await service.ask({ client: request.pg, userId: request.auth.userId, tenancy: request.tenancy }, request.body));
}
