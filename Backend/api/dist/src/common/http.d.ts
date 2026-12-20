import type { FastifyPluginAsync, FastifyPluginOptions, RawServerDefault } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
/**
 * Every module's `<name>.routes.ts` should type its exported plugin with this
 * alias so schemas attached via Fastify's `schema` option get full inference
 * from Zod (request/response types), instead of falling back to `unknown`.
 */
export type FastifyPluginAsyncZod = FastifyPluginAsync<FastifyPluginOptions, RawServerDefault, ZodTypeProvider>;
/** Common HTTP status codes used across modules, so nobody hand-types a magic number. */
export declare const HTTP_STATUS: {
    readonly OK: 200;
    readonly CREATED: 201;
    readonly ACCEPTED: 202;
    readonly NO_CONTENT: 204;
    readonly NOT_MODIFIED: 304;
    readonly BAD_REQUEST: 400;
    readonly UNAUTHORIZED: 401;
    readonly FORBIDDEN: 403;
    readonly NOT_FOUND: 404;
    readonly CONFLICT: 409;
    readonly INTERNAL_SERVER_ERROR: 500;
    readonly SERVICE_UNAVAILABLE: 503;
};
/**
 * Long operations return 202 + jobId, client polls /api/v1/jobs/:jobId
 * (HANDOFF §6.5). No module uses this yet in Phase 1 — added so the
 * convention is established before the first job-backed endpoint lands.
 */
export interface AcceptedJobResponse {
    jobId: string;
}
