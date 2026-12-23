import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import type { FastifyPluginAsync } from 'fastify';
import fp from 'fastify-plugin';

import { env } from '../config/env.js';

/** Cross-cutting security/transport plugins (HANDOFF §2.2). */
export const securityPlugin: FastifyPluginAsync = fp(async (app) => {
  await app.register(helmet);

  await app.register(cors, {
    // Open for local dev, where the portals run on their own ports. In production
    // the reverse proxy serves every portal and the API from the same address
    // (docs/docker.md), so no other website has a reason to read the API.
    origin: env.NODE_ENV !== 'production',
    // File downloads (T-0404 export) name the file here; the browser hides
    // non-safelisted headers from cross-origin JS unless they are exposed.
    exposedHeaders: ['Content-Disposition', 'Retry-After'],
  });

  await app.register(rateLimit, {
    max: env.RATE_LIMIT_MAX,
    timeWindow: '1 minute',
  });

  await app.register(multipart, {
    limits: {
      // Generous enough for a bank statement PDF/scan (HANDOFF §6.4); the
      // statement module (Phase 4) is the first real consumer.
      fileSize: 25 * 1024 * 1024,
    },
  });
});
