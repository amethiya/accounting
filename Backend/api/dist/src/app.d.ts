import { type FastifyInstance } from 'fastify';
/**
 * Builds (but does not start listening on) a fully-configured Fastify
 * instance. Kept separate from main.ts so tests can build an app and use
 * `.inject()` / Supertest without binding a real port.
 *
 * Phase 2 plugin order (PROGRESS.md "Next" item 1, HANDOFF §3.2's folder
 * layout comment): error handler → security → audit → auth → tenancy → rbac
 * → routes.
 *   - error handler first: must be registered before anything that can throw.
 *   - audit before auth/rbac: both depend on the `AuditWriter` being wired
 *     (plugins/audit.plugin.ts) before any route that records an entry runs;
 *     it has no request hook of its own, so "before routes" is what matters.
 *   - auth before tenancy before rbac: each reads what the previous one
 *     attached to the request — see common/context.ts's header comment for
 *     the exact chain (request.auth → request.tenancy → the permission
 *     check) and each plugin's own doc comment for why.
 */
export declare function buildApp(): FastifyInstance;
