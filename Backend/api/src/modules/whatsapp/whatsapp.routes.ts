import { portalWhatsAppView } from '@books/shared';
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';

import { isOurVerifyToken, whatsappConfig } from './whatsapp.client.js';
import * as service from './whatsapp.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS, type FastifyPluginAsyncZod } from '../../common/http.js';
import { pool } from '../../db/client.js';
import { enqueueWhatsApp } from '../../jobs/queues.js';
import { firmGuard } from '../ca-workspace/ca-workspace.controller.js';
import { companyGuard } from '../client-requests/client-requests.controller.js';

/** Where the app says which number to write to. */
export const whatsappRoutes: FastifyPluginAsyncZod = async (app) => {
  const schema = { tags: ['whatsapp'], response: { 200: portalWhatsAppView } };
  const view = (request: FastifyRequest) => service.view(request.pg!, request.auth!.userId);
  app.get('/portal/whatsapp', { config: { requiredPermission: 'portal.view' }, preValidation: companyGuard, schema }, view);
  app.get('/practice/portal/whatsapp', { config: { requiredPermission: 'portal.view' }, preValidation: firmGuard, schema }, view);
};

const verifyQuery = z.object({ 'hub.mode': z.literal('subscribe'), 'hub.verify_token': z.string().max(500), 'hub.challenge': z.string().max(500) });

/**
 * Called by WhatsApp, without a signed-in user. A message is trusted only through its signature over the exact bytes, so
 * this plugin (not wrapped in `fp`, hence on its own) keeps bodies as text.
 */
export const whatsappPublicRoutes: FastifyPluginAsync = async (app) => {
  app.removeContentTypeParser('application/json');
  app.addContentTypeParser('application/json', { parseAs: 'string', bodyLimit: 1024 * 1024 }, (_request, body, done) => done(null, body));
  const config = { public: true, rateLimit: { max: 3000, timeWindow: '1 minute' } };

  /** Meta checks once that the address is ours. */
  app.get('/whatsapp/webhook', { config, schema: { hide: true } }, async (request, reply) => {
    const cfg = whatsappConfig();
    const query = verifyQuery.safeParse(request.query);
    if (!cfg || !query.success || !isOurVerifyToken(cfg, query.data['hub.verify_token'])) throw new AppError('WHATSAPP_SIGNATURE_INVALID');
    await reply.type('text/plain; charset=utf-8').send(query.data['hub.challenge']);
  });

  app.post('/whatsapp/webhook', { config, schema: { hide: true } }, async (request, reply) => {
    const signature = request.headers['x-hub-signature-256'];
    const ids = await service.receive(pool, typeof request.body === 'string' ? request.body : '', Array.isArray(signature) ? signature[0] : signature);
    // Stored already: with the queue down, the start-up sweep picks them up, and WhatsApp still gets its answer.
    for (const messageId of ids) enqueueWhatsApp({ kind: 'message', messageId }).catch(() => request.log.warn('A WhatsApp message could not be queued.'));
    await reply.status(HTTP_STATUS.OK).send();
  });
};
