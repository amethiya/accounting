import type { FastifyPluginAsync, FastifyPluginOptions, RawServerDefault } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';

/**
 * Every module's `<name>.routes.ts` should type its exported plugin with this
 * alias so schemas attached via Fastify's `schema` option get full inference
 * from Zod (request/response types), instead of falling back to `unknown`.
 */
export type FastifyPluginAsyncZod = FastifyPluginAsync<
  FastifyPluginOptions,
  RawServerDefault,
  ZodTypeProvider
>;

/** Common HTTP status codes used across modules, so nobody hand-types a magic number. */
export const HTTP_STATUS = {
  OK: 200,
  CREATED: 201,
  ACCEPTED: 202,
  NO_CONTENT: 204,
  NOT_MODIFIED: 304,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  INTERNAL_SERVER_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
} as const;

/**
 * Long operations return 202 + jobId, client polls /api/v1/jobs/:jobId
 * (HANDOFF §6.5). No module uses this yet in Phase 1 — added so the
 * convention is established before the first job-backed endpoint lands.
 */
export interface AcceptedJobResponse {
  jobId: string;
}
