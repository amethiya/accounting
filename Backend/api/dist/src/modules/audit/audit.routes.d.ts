import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * The audit trail is readable, never writable over HTTP: entries are written by the modules that cause them
 * (HANDOFF 9.3). Only GET routes exist here. `/audit/facets` is registered before `/audit/:id`.
 */
export declare const auditRoutes: FastifyPluginAsyncZod;
