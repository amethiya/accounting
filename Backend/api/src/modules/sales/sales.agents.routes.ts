import { agentBody, agentListQuery, agentListResponse, agentView, salesIdParams, updateAgentBody } from '@books/shared';

import * as agents from './sales.agents.service.js';
import { companyGuard, salesCtxOf } from './sales.documents.controller.js';
import { HTTP_STATUS, type FastifyPluginAsyncZod } from '../../common/http.js';

/** Agents and brokers, `/api/v1/sales/agents`. The company comes from the caller's session, never from the client. */
export const salesAgentsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['sales'];
  const preValidation = companyGuard;

  app.get(
    '/sales/agents',
    { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, querystring: agentListQuery, response: { 200: agentListResponse } } },
    async (request) => agents.list(await salesCtxOf(request), request.query),
  );
  app.post(
    '/sales/agents',
    { config: { requiredPermission: 'sales.create' }, preValidation, schema: { tags, body: agentBody, response: { 201: agentView } } },
    async (request, reply) => reply.status(HTTP_STATUS.CREATED).send(await agents.create(await salesCtxOf(request), request.body)),
  );
  app.put(
    '/sales/agents/:id',
    { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, params: salesIdParams, body: updateAgentBody, response: { 200: agentView } } },
    async (request) => agents.update(await salesCtxOf(request), request.params.id, request.body),
  );
};
