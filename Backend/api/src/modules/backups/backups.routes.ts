import { backupNameParams, backupOverview } from '@books/shared';
import type { FastifyRequest } from 'fastify';

import * as service from './backups.admin.service.js';
import { AppError } from '../../common/errors.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
import { HTTP_STATUS } from '../../common/http.js';

/** Platform scope only: a company, firm or partner holding `settings.view` gets 403. */
function ctxOf(request: FastifyRequest): service.BackupAdminCtx {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.scopeType !== 'platform') throw new AppError('TENANCY_SCOPE_FORBIDDEN');
  return { client: request.pg, actor: { userId: request.auth.userId, ip: request.ip, requestId: request.id } };
}

/** T-6001: the server's backups in the admin portal. Both actions only join the queue, so they answer 202 with the page as it now is. */
export const backupRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['platform'];
  const edit = { requiredPermission: 'settings.edit' } as const;
  app.get(
    '/platform/backups',
    { config: { requiredPermission: 'settings.view' }, schema: { tags, summary: 'Backups on this server, the last run and the next', response: { 200: backupOverview } } },
    async (request) => {
      ctxOf(request);
      return service.getOverview();
    },
  );
  app.post('/platform/backups', { config: edit, schema: { tags, summary: 'Make a backup now', response: { 202: backupOverview } } }, async (request, reply) =>
    reply.status(HTTP_STATUS.ACCEPTED).send(await service.startBackup(ctxOf(request))),
  );
  app.post(
    '/platform/backups/:name/check',
    { config: edit, schema: { tags, summary: 'Read a backup back in full to prove it is good', params: backupNameParams, response: { 202: backupOverview } } },
    async (request, reply) => {
      ctxOf(request);
      return reply.status(HTTP_STATUS.ACCEPTED).send(await service.startCheck(request.params.name));
    },
  );
};
