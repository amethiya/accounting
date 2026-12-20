import type { FastifyInstance } from 'fastify';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// `import type` is erased entirely at compile time, so this does not violate
// the "app.js must only be reached via a dynamic import()" rule below.
import type { buildApp as BuildAppFn } from '../src/app.js';
// See tests/integration/helpers/live-env.ts's doc comment: importing it (for
// its named exports) also runs its top-level side effect of pointing
// src/config/env.ts at the real Postgres/Redis. src/app.ts itself is only
// ever reached below via a dynamic `import()`, inside `beforeAll` — it
// cannot be a static import in this file, because it (transitively) reads
// `src/config/env.ts` at module-import time, before this file's own body
// would get a chance to run.
import { demoEmail, DEMO_PASSWORD } from './integration/helpers/live-env.js';
import { readyTestApp } from './integration/helpers/test-app.js';
import { permissionsForRole, SYSTEM_ROLES } from '../src/db/seeds/permission-matrix.js';

/**
 * T-0203 AC1 / HANDOFF §5.4's mandatory suite: "a parametrized suite over
 * all 16 roles asserting the exact set of reachable endpoints (everything
 * else → 403)". B7 (tenancy.plugin.ts no longer hard-coding `scopeType:
 * 'company'`) is what makes this suite meaningful at all — before that fix,
 * every partner/ca_firm/platform-scoped role 403'd on every route
 * regardless of its actual grants, which would have made a matrix test
 * pass for the wrong reason.
 *
 * This is a starting point, not exhaustive (per the instruction that
 * created it) — one representative permission-gated endpoint
 * (`GET /api/v1/permissions`, gated on `roles.view`) is checked against
 * every one of the 16 seeded demo roles' real, seeded grants (read from
 * `permission-matrix.ts`'s `permissionsForRole`, the single source of truth
 * the seed itself is built from), plus the fail-closed default this ticket
 * is centrally about. Extending it to more endpoints/permission keys is
 * follow-up work, not required to land this pass.
 */

let app: FastifyInstance;
let buildApp: typeof BuildAppFn;

beforeAll(async () => {
  ({ buildApp } = await import('../src/app.js'));
  app = buildApp();
  await readyTestApp(app);
}, 30_000);

afterAll(async () => {
  await app.close();
});

async function login(email: string): Promise<{ accessToken: string } | null> {
  const res = await request(app.server).post('/api/v1/auth/login').send({ email, password: DEMO_PASSWORD });
  return res.status === 200 ? (res.body as { accessToken: string }) : null;
}

describe('RBAC matrix — GET /api/v1/permissions (requiredPermission: roles.view)', () => {
  it.each(SYSTEM_ROLES.map((role) => [role.slug, role.name] as const))(
    '%s (%s): reachable iff the seeded matrix grants roles.view',
    async (slug) => {
      const shouldReach = permissionsForRole(slug).includes('roles.view');

      const login1 = await login(demoEmail(slug));
      expect(login1, `demo-${slug} must be able to log in at all`).not.toBeNull();

      const res = await request(app.server)
        .get('/api/v1/permissions')
        .set('Authorization', `Bearer ${login1!.accessToken}`);

      if (shouldReach) {
        expect(res.status, `${slug} holds roles.view and should reach this route`).toBe(200);
      } else {
        expect(res.status, `${slug} does not hold roles.view and must be denied`).toBe(403);
      }
    },
  );
});

describe('RBAC matrix — fail-closed default (HANDOFF §5.4, T-0203 AC1)', () => {
  it('a route declaring no requiredPermission/public/selfService denies every role, not just some', async () => {
    const throwawayApp = buildApp();
    throwawayApp.get('/api/v1/__rbac_matrix_no_permission_test_only', async () => ({ ok: true }));
    await readyTestApp(throwawayApp);

    try {
      // super-admin holds every permission there is ({ kind: 'all' }) — if
      // even Super Admin is denied, the default is genuinely fail-closed
      // rather than "closed for everyone except platform".
      const login1 = await login(demoEmail('super-admin'));
      expect(login1).not.toBeNull();

      const res = await request(throwawayApp.server)
        .get('/api/v1/__rbac_matrix_no_permission_test_only')
        .set('Authorization', `Bearer ${login1!.accessToken}`);

      expect(res.status).toBe(403);
    } finally {
      await throwawayApp.close();
    }
  });

  it('an unknown permission key denies rather than allows (T-0203 AC2)', async () => {
    const throwawayApp = buildApp();
    throwawayApp.get(
      '/api/v1/__rbac_matrix_unknown_permission_test_only',
      // `as never`: this key is deliberately outside the seeded matrix —
      // exactly the case rbac.plugin.ts's `isKnownPermissionKey` must reject.
      { config: { requiredPermission: 'company.not_a_real_action' as never } },
      async () => ({ ok: true }),
    );
    await readyTestApp(throwawayApp);

    try {
      const login1 = await login(demoEmail('super-admin'));
      expect(login1).not.toBeNull();

      const res = await request(throwawayApp.server)
        .get('/api/v1/__rbac_matrix_unknown_permission_test_only')
        .set('Authorization', `Bearer ${login1!.accessToken}`);

      expect(res.status).toBe(403);
    } finally {
      await throwawayApp.close();
    }
  });
});
