import fastifyJwt from '@fastify/jwt';
import fp from 'fastify-plugin';
import { AppError } from '../common/errors.js';
import { env } from '../config/env.js';
import { getSessionEntry } from '../lib/session-events.js';
/**
 * T-0204 / design doc §3.2 — verifies the JWT, checks the session against
 * Redis, attaches `request.auth`. Fail-closed when Redis is unreachable.
 *
 * Registers `@fastify/jwt` (decorating `request.jwtVerify` / `reply.jwtSign`,
 * used by auth.controller.ts to issue access tokens) and must run before
 * tenancy.plugin and rbac.plugin — see common/context.ts for the full chain
 * and what each plugin reads/writes.
 *
 * `public: true` and `selfService: true` routes both still get an
 * *attempted* verification skip for `public` (there is no caller to
 * authenticate — e.g. /health, /auth/login, /auth/refresh); `selfService`
 * routes DO need `request.auth`, so they go through the same check as every
 * other route below.
 */
export const authPlugin = fp(async (app) => {
    await app.register(fastifyJwt, {
        secret: env.JWT_SECRET,
    });
    app.addHook('onRequest', async (request) => {
        const config = request.routeOptions.config;
        if (config.public === true) {
            return;
        }
        const header = request.headers.authorization;
        if (!header?.startsWith('Bearer ')) {
            throw new AppError('AUTH_TOKEN_MISSING');
        }
        let payload;
        try {
            payload = await request.jwtVerify();
        }
        catch {
            throw new AppError('AUTH_TOKEN_INVALID');
        }
        // Design doc §3.2 step 3-4, and §3.2's fail-closed rule: a Redis error
        // here is NOT treated as "session probably fine" — it denies, exactly
        // like every other auth check that cannot be performed.
        let entry;
        try {
            entry = await getSessionEntry(payload.sid);
        }
        catch (err) {
            request.log.error({ err }, 'auth.plugin: session registry check failed; denying (fail-closed)');
            throw new AppError('SESSION_VERIFY_FAILED', undefined, { cause: err });
        }
        if (!entry) {
            throw new AppError('SESSION_SIGNED_OUT');
        }
        request.auth = { userId: payload.sub, sessionId: payload.sid, email: entry.email };
    });
});
//# sourceMappingURL=auth.plugin.js.map