import { z } from 'zod';

/**
 * The health contract, shared by the API and both portals.
 *
 * It lives here rather than in `backend` because a response shape that only one
 * side knows about is a shape that drifts — the same reasoning behind keeping the
 * parser contract in this package.
 */

/** Result of checking a single dependency: Postgres, Redis, or the parser service. */
export const checkResult = z.object({
  ok: z.boolean(),
  latencyMs: z.number().nonnegative().optional(),
  error: z.string().optional(),
});
export type CheckResult = z.infer<typeof checkResult>;

/**
 * `GET /api/v1/health`. Always 200 while the API itself is up, even when a
 * dependency is down — a failed dependency is reported inside `checks` rather
 * than turning into a 503 for the whole application.
 */
export const healthResponse = z.object({
  status: z.literal('ok'),
  uptime: z.number().nonnegative(),
  version: z.string(),
  checks: z.object({
    db: checkResult,
    redis: checkResult,
    parser: checkResult,
  }),
});
export type HealthResponse = z.infer<typeof healthResponse>;
