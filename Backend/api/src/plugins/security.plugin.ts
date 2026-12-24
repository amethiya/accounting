import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import type { FastifyPluginAsync } from 'fastify';
import fp from 'fastify-plugin';

import { env } from '../config/env.js';

/**
 * True for a page of ours: on the API's own host (any port, as in development), on the web app's host, or on the
 * platform's base domain or below it, where partner brands and the admin portal live.
 */
export function isPortalOrigin(origin: string | undefined, apiHost: string): boolean {
  if (!origin || !URL.canParse(origin)) return false;
  const { hostname, protocol } = new URL(origin);
  if (env.NODE_ENV === 'production' && protocol !== 'https:') return false;
  const base = env.PLATFORM_BASE_DOMAIN.toLowerCase();
  return hostname === apiHost || hostname === new URL(env.WEB_APP_URL).hostname || hostname === base || hostname.endsWith(`.${base}`);
}

/** Cross-cutting security/transport plugins (HANDOFF §2.2). */
export const securityPlugin: FastifyPluginAsync = fp(async (app) => {
  await app.register(helmet);

  await app.register(cookie);

  await app.register(cors, {
    delegator: (request, callback) => {
      const ours = isPortalOrigin(request.headers.origin, request.hostname);
      callback(null, {
        // Open while developing. In production no other website has a reason to read the API.
        origin: env.NODE_ENV !== 'production' || ours,
        // Only our own portals may send and receive the sign-in cookie.
        credentials: ours,
        // File downloads (T-0404 export) name the file here; the browser hides
        // non-safelisted headers from cross-origin JS unless they are exposed.
        exposedHeaders: ['Content-Disposition', 'Retry-After'],
      });
    },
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
