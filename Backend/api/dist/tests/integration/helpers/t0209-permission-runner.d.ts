import type { FastifyInstance } from 'fastify';
import type { Client } from 'pg';
import type { DemoIds } from './t0209-fixtures.js';
import type { RouteCase } from './t0209-permission-routes.js';
/**
 * Runs the T-0209 permission matrix for one group of routes, logging in
 * EXACTLY ONCE per role (cached) rather than once per (role, route) pair —
 * `security.plugin.ts` registers `@fastify/rate-limit` at 100 req/min per
 * app instance with no per-route exclusion, and this suite is split into
 * three files (partners / ca-firms / memberships) specifically to stay
 * comfortably under that cap even with caching (16 logins + up to 4 routes x
 * 16 roles = 80 requests per file).
 */
export declare function runPermissionMatrix(opts: {
    getApp: () => FastifyInstance;
    getAdminClient: () => Client;
    getDemo: () => DemoIds;
    routes: RouteCase[];
}): void;
