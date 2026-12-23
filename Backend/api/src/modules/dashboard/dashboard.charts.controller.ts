import type { BusinessChartKey, BusinessChartQuery, DashboardName, PracticeChartKey, UpdateDashboardLayoutBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as charts from './dashboard.charts.service.js';
import { callerOf, scoped } from './dashboard.controller.js';
import * as layout from './dashboard.layout.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';

/** HTTP translation only. The company, the firm and the user come from the session, never from the client. */
export async function getBusinessChart(request: FastifyRequest, reply: FastifyReply) {
  const { key } = request.params as { key: BusinessChartKey };
  const { period } = request.query as BusinessChartQuery;
  const { auth, tenancy, ctx } = scoped(request);
  return reply.status(HTTP_STATUS.OK).send(await charts.businessChart(ctx, await callerOf(auth, tenancy), key, period));
}

export async function getPracticeChart(request: FastifyRequest, reply: FastifyReply) {
  const { key } = request.params as { key: PracticeChartKey };
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  return reply.status(HTTP_STATUS.OK).send(await charts.practiceChart({ client: request.pg, userId: request.auth.userId, tenancy: request.tenancy }, key));
}

function own(request: FastifyRequest) {
  if (!request.pg || !request.auth) throw new AppError('AUTH_REQUIRED');
  return { client: request.pg, userId: request.auth.userId };
}

export const getLayout = async (request: FastifyRequest<{ Params: { dashboard: DashboardName } }>, reply: FastifyReply) =>
  reply.status(HTTP_STATUS.OK).send(await layout.getLayout(own(request), request.params.dashboard));

export const saveLayout = async (request: FastifyRequest<{ Params: { dashboard: DashboardName }; Body: UpdateDashboardLayoutBody }>, reply: FastifyReply) =>
  reply.status(HTTP_STATUS.OK).send(await layout.saveLayout(own(request), request.params.dashboard, request.body));
