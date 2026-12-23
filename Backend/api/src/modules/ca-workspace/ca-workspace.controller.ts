import type { PracticeClientSummaryQuery, PracticeStatementUploadsQuery } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as service from './ca-workspace.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as statementPractice from '../statement/statement.practice.service.js';

/** HTTP translation only. The firm comes from the verified `X-Scope: ca_firm:<id>`, never from the client. */
function inputOf(request: FastifyRequest) {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  return { client: request.pg, userId: request.auth.userId, tenancy: request.tenancy };
}

export async function firmGuard(request: FastifyRequest): Promise<void> {
  const { tenancy } = inputOf(request);
  if (tenancy.scopeType !== 'ca_firm' || tenancy.caFirmId === null) throw new AppError('TENANCY_SCOPE_REQUIRED');
}

export async function summary(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.clientSummary(inputOf(request), request.query as PracticeClientSummaryQuery));
}

export async function bankAccounts(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await statementPractice.bankAccounts(await statementPractice.buildCtx(inputOf(request))));
}

export async function statementUploads(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await statementPractice.buildCtx(inputOf(request));
  await reply.status(HTTP_STATUS.OK).send(await statementPractice.uploads(ctx, request.query as PracticeStatementUploadsQuery));
}
