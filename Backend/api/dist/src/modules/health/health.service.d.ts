import type { HealthResponse } from './health.schema.js';
/**
 * Checks db, redis and the parser service in parallel. Never throws — a
 * failed dependency is reported as `{ ok: false, error }`, not an exception,
 * so the route can always answer 200 (health.controller.ts).
 */
export declare function getHealth(): Promise<HealthResponse>;
