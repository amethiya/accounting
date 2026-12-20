import { afterAll } from 'vitest';
import './helpers/live-env.js';
import { enumerateRoutes, runRouteMatrix } from './helpers/t0207-route-matrix.js';
import { isTenancyCaFirmsRoute } from './helpers/t0207-route-partitions.js';
import { readyTestApp } from './helpers/test-app.js';
/**
 * T-0207 — the tenancy module's route-surface matrix, part 3 of 4
 * (rate-limit budget): the `ca-firms` routes. See
 * `helpers/t0207-route-matrix.ts` for what this checks.
 */
const { buildApp } = await import('../../src/app.js');
const app = buildApp();
const allRoutes = enumerateRoutes(app);
await readyTestApp(app);
afterAll(async () => {
    await app.close();
});
const routes = allRoutes.filter(isTenancyCaFirmsRoute);
runRouteMatrix({ getApp: () => app, routes });
//# sourceMappingURL=rbac-matrix-tenancy-c.test.js.map