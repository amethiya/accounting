import type { FastifyInstance } from 'fastify';
import request from 'supertest';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import { demoEmail, DEMO_PASSWORD } from './helpers/live-env.js';
import { classifyRoute, enumerateRoutes } from './helpers/t0207-route-matrix.js';
import { readyTestApp } from './helpers/test-app.js';

/**
 * T-0207 — proves the matrix suite actually catches drift, rather than
 * silently trusting the app's own fail-closed behaviour to make every test
 * pass by accident (see `helpers/t0207-route-matrix.ts`'s header comment for
 * the full reasoning).
 *
 * Two separate things are proven, each with both a unit-level check on the
 * exact `classifyRoute` function `runRouteMatrix` calls per route, and an
 * end-to-end HTTP check:
 *
 *   1. A route registered with NO public/selfService/requiredPermission at
 *      all makes the suite's own classification step throw — it does not
 *      get silently swept into "deny everyone" and pass unnoticed — AND is
 *      denied `403` for every caller including Super Admin (fail-closed).
 *   2. A route declaring an UNKNOWN permission key (a typo, or a module/
 *      action that doesn't exist in `permission-matrix.ts`) makes
 *      classification throw the same way, AND is likewise denied for every
 *      caller including Super Admin.
 *
 * Every throwaway route below lives only on a locally-built app instance
 * that is closed at the end of each test — nothing here touches the real
 * route table in `src/app.ts`.
 */

let throwawayApp: FastifyInstance | undefined;

// Loading the whole app for the first time takes several seconds; doing it here
// keeps that out of the first test's own time limit.
beforeAll(async () => {
  await import('../../src/app.js');
}, 60_000);

afterEach(async () => {
  await throwawayApp?.close();
  throwawayApp = undefined;
});

describe('T-0207 drift protection', () => {
  it('a route with no public/selfService/requiredPermission makes classifyRoute throw (the suite fails loudly, not silently)', async () => {
    const { buildApp } = await import('../../src/app.js');
    throwawayApp = buildApp();
    const routes = enumerateRoutes(throwawayApp);
    throwawayApp.get('/api/v1/__t0207_drift_no_permission_test_only', { config: {} }, async () => ({ ok: true }));
    await readyTestApp(throwawayApp);

    const injected = routes.find((r) => r.url === '/api/v1/__t0207_drift_no_permission_test_only');
    expect(injected, 'the injected route must actually have been captured by enumerateRoutes').toBeDefined();
    expect(() => classifyRoute(injected!)).toThrow(/declares none of public\/selfService\/requiredPermission/);
  });

  it('...and is denied 403 for every caller, including Super Admin (fail-closed)', async () => {
    const { buildApp } = await import('../../src/app.js');
    throwawayApp = buildApp();
    throwawayApp.get('/api/v1/__t0207_drift_no_permission_test_only', { config: {} }, async () => ({ ok: true }));
    await readyTestApp(throwawayApp);

    const login = await request(throwawayApp.server)
      .post('/api/v1/auth/login')
      .send({ email: demoEmail('super-admin'), password: DEMO_PASSWORD });
    expect(login.status).toBe(200);

    const res = await request(throwawayApp.server)
      .get('/api/v1/__t0207_drift_no_permission_test_only')
      .set('Authorization', `Bearer ${(login.body as { accessToken: string }).accessToken}`);
    expect(res.status).toBe(403);
  });

  it('a route with an UNKNOWN requiredPermission key makes classifyRoute throw', async () => {
    const { buildApp } = await import('../../src/app.js');
    throwawayApp = buildApp();
    const routes = enumerateRoutes(throwawayApp);
    throwawayApp.get(
      '/api/v1/__t0207_drift_unknown_permission_test_only',
      // `as never`: deliberately outside the seeded matrix — exactly the
      // case `isKnownPermissionKey` (rbac.plugin.ts) must reject.
      { config: { requiredPermission: 'company.not_a_real_action' as never } },
      async () => ({ ok: true }),
    );
    await readyTestApp(throwawayApp);

    const injected = routes.find((r) => r.url === '/api/v1/__t0207_drift_unknown_permission_test_only');
    expect(injected).toBeDefined();
    expect(() => classifyRoute(injected!)).toThrow(/not a known permission key/);
  });

  it('...and is denied 403 for every caller, including Super Admin (fail-closed)', async () => {
    const { buildApp } = await import('../../src/app.js');
    throwawayApp = buildApp();
    throwawayApp.get(
      '/api/v1/__t0207_drift_unknown_permission_test_only',
      { config: { requiredPermission: 'company.not_a_real_action' as never } },
      async () => ({ ok: true }),
    );
    await readyTestApp(throwawayApp);

    const login = await request(throwawayApp.server)
      .post('/api/v1/auth/login')
      .send({ email: demoEmail('super-admin'), password: DEMO_PASSWORD });
    expect(login.status).toBe(200);

    const res = await request(throwawayApp.server)
      .get('/api/v1/__t0207_drift_unknown_permission_test_only')
      .set('Authorization', `Bearer ${(login.body as { accessToken: string }).accessToken}`);
    expect(res.status).toBe(403);
  });
});
