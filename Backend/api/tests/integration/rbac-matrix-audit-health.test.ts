import type { FastifyInstance } from 'fastify';
import { afterAll } from 'vitest';

// See helpers/live-env.ts's doc comment — imported first, for its side
// effect, before the dynamic import() of src/app.js below.
import './helpers/live-env.js';
import { enumerateRoutes, runRouteMatrix, type EnumeratedRoute } from './helpers/t0207-route-matrix.js';
import { isAuditHealthRoute } from './helpers/t0207-route-partitions.js';
import { readyTestApp } from './helpers/test-app.js';

/**
 * T-0207 — the audit and health modules' slice of the full route-surface
 * matrix. Split from the other modules purely for the rate-limit budget
 * (`security.plugin.ts`: 100 req/min per app instance) — see
 * `helpers/t0207-route-matrix.ts`'s header comment for what this suite
 * actually checks and why.
 *
 * Uses a top-level `await` (this file's module body pauses on
 * `app.ready()`) so the route list — discovered by hooking `onRoute` before
 * `ready()` resolves — is available synchronously by the time `describe`/
 * `it` blocks are registered below, the same way `SYSTEM_ROLES` is normally
 * available at collection time in every other RBAC suite.
 */

const { buildApp } = await import('../../src/app.js');
const app: FastifyInstance = buildApp();
const allRoutes = enumerateRoutes(app);
await readyTestApp(app);

afterAll(async () => {
  await app.close();
});

const routes: EnumeratedRoute[] = allRoutes.filter(isAuditHealthRoute);

runRouteMatrix({ getApp: () => app, routes });
