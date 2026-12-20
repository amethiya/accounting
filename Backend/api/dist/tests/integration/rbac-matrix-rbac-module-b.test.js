import { afterAll } from 'vitest';
import './helpers/live-env.js';
import { enumerateRoutes, runRouteMatrix } from './helpers/t0207-route-matrix.js';
import { isRbacModuleBRoute } from './helpers/t0207-route-partitions.js';
import { readyTestApp } from './helpers/test-app.js';
/**
 * T-0207 — the rbac module's route-surface matrix, part 2 of 2 (rate-limit
 * budget). See `helpers/t0207-route-matrix.ts` for what this checks.
 */
const { buildApp } = await import('../../src/app.js');
const app = buildApp();
const allRoutes = enumerateRoutes(app);
await readyTestApp(app);
afterAll(async () => {
    await app.close();
});
const routes = allRoutes.filter(isRbacModuleBRoute);
runRouteMatrix({ getApp: () => app, routes });
//# sourceMappingURL=rbac-matrix-rbac-module-b.test.js.map