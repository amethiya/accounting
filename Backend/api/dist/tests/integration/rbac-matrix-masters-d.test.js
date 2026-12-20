import { afterAll } from 'vitest';
import './helpers/live-env.js';
import { enumerateRoutes, runRouteMatrix } from './helpers/t0207-route-matrix.js';
import { isMastersHsnCodesOrExpenseCategoriesRoute } from './helpers/t0207-route-partitions.js';
import { readyTestApp } from './helpers/test-app.js';
/**
 * T-0301 — masters route-surface matrix, part 4 of 4: `hsn-codes` and
 * `expense-categories` (10 routes). See `rbac-matrix-masters-a.test.ts`'s
 * header comment for what this suite does and does not check.
 */
const { buildApp } = await import('../../src/app.js');
const app = buildApp();
const allRoutes = enumerateRoutes(app);
await readyTestApp(app);
afterAll(async () => {
    await app.close();
});
const routes = allRoutes.filter(isMastersHsnCodesOrExpenseCategoriesRoute);
runRouteMatrix({ getApp: () => app, routes });
//# sourceMappingURL=rbac-matrix-masters-d.test.js.map