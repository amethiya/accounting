import { afterAll } from 'vitest';
import './helpers/live-env.js';
import { enumerateRoutes, runRouteMatrix } from './helpers/t0207-route-matrix.js';
import { isAuthModuleRoute } from './helpers/t0207-route-partitions.js';
import { readyTestApp } from './helpers/test-app.js';
/**
 * T-0207 — the auth module's slice of the full route-surface matrix. See
 * `helpers/t0207-route-matrix.ts`'s header comment for what this checks;
 * split by module purely for the rate-limit budget.
 */
const { buildApp } = await import('../../src/app.js');
const app = buildApp();
const allRoutes = enumerateRoutes(app);
await readyTestApp(app);
afterAll(async () => {
    await app.close();
});
// The entire auth module: 2 public, 7 selfService (cheap, role-invariant —
// see t0207-route-matrix.ts), 2 requiredPermission x 16 roles. All comfortably
// under the 100 req/min budget together.
const routes = allRoutes.filter(isAuthModuleRoute);
runRouteMatrix({ getApp: () => app, routes });
//# sourceMappingURL=rbac-matrix-auth.test.js.map