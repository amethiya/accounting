import type { FastifyPluginAsync } from 'fastify';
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
export declare const authPlugin: FastifyPluginAsync;
