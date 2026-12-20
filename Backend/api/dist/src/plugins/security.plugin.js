import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import fp from 'fastify-plugin';
import { env } from '../config/env.js';
/** Cross-cutting security/transport plugins (HANDOFF §2.2). */
export const securityPlugin = fp(async (app) => {
    await app.register(helmet);
    await app.register(cors, {
        // TODO(lead): restrict to the real frontend and admin origins once
        // they have fixed local ports/domains — open is fine for local dev only.
        origin: true,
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
//# sourceMappingURL=security.plugin.js.map