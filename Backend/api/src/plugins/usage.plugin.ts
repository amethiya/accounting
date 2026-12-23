import { usageAreaOf } from '@books/shared';
import type { FastifyPluginAsync } from 'fastify';
import fp from 'fastify-plugin';

import { AppError } from '../common/errors.js';
import { pool } from '../db/client.js';
import { countersFor, FLUSH_EVERY_MS, UsageRecorder } from '../modules/platform-admin/usage.recorder.js';

declare module 'fastify' {
  interface FastifyInstance {
    usageRecorder: UsageRecorder;
  }
  interface FastifyRequest {
    /** The reason of the error this request ended with, for the usage counts. */
    failReason?: string;
  }
}

/**
 * M46: after each answer, counts the part of the app it belongs to. It never delays or changes an answer, and a failure to
 * save the counts is only logged.
 */
export const usagePlugin: FastifyPluginAsync = fp(async (app) => {
  const recorder = new UsageRecorder(pool);
  app.decorate('usageRecorder', recorder);

  const flush = () => recorder.flush().catch((err: unknown) => app.log.warn({ err }, 'usage.plugin: could not save the usage counts'));
  const timer = setInterval(() => void flush(), FLUSH_EVERY_MS);
  timer.unref();

  app.addHook('onError', async (request, _reply, error) => {
    if (error instanceof AppError) request.failReason = error.reason;
  });

  app.addHook('onResponse', async (request, reply) => {
    const { auth, tenancy } = request;
    const route = request.routeOptions.url;
    if (!auth || !tenancy || !route) return;
    const area = usageAreaOf(route, request.method);
    if (area) recorder.add({ userId: auth.userId, tenancy }, area, countersFor({ method: request.method, status: reply.statusCode, reason: request.failReason ?? null, ms: reply.elapsedTime }));
  });

  app.addHook('onClose', async () => {
    clearInterval(timer);
    await flush();
  });
});
