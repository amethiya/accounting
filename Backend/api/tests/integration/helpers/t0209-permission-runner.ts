import type { FastifyInstance } from 'fastify';
import type { Client } from 'pg';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { demoEmail, DEMO_PASSWORD } from './live-env.js';
import type { DemoIds } from './t0209-fixtures.js';
import type { RouteCase } from './t0209-permission-routes.js';
import { permissionsForRole, SYSTEM_ROLES, type ScopeType } from '../../../src/db/seeds/permission-matrix.js';

const roleScope = new Map(SYSTEM_ROLES.map((r) => [r.slug, r.scopeType] as const));

/**
 * Runs the T-0209 permission matrix for one group of routes, logging in
 * EXACTLY ONCE per role (cached) rather than once per (role, route) pair —
 * `security.plugin.ts` registers `@fastify/rate-limit` at 100 req/min per
 * app instance with no per-route exclusion, and this suite is split into
 * three files (partners / ca-firms / memberships) specifically to stay
 * comfortably under that cap even with caching (16 logins + up to 4 routes x
 * 16 roles = 80 requests per file).
 */
export function runPermissionMatrix(opts: {
  getApp: () => FastifyInstance;
  getAdminClient: () => Client;
  getDemo: () => DemoIds;
  routes: RouteCase[];
}): void {
  const tokenCache = new Map<string, string>();

  async function login(slug: string): Promise<string> {
    const res = await request(opts.getApp().server)
      .post('/api/v1/auth/login')
      .send({ email: demoEmail(slug), password: DEMO_PASSWORD });
    if (res.status !== 200) throw new Error(`login as demo-${slug} failed: ${res.status} ${JSON.stringify(res.body)}`);
    const token = (res.body as { accessToken: string }).accessToken;
    tokenCache.set(slug, token);
    return token;
  }

  async function tokenFor(slug: string): Promise<string> {
    const cached = tokenCache.get(slug);
    if (cached) return cached;
    return login(slug);
  }

  /**
   * T-0207 finding 3 fix (this cache has the identical shape to, and the
   * same one-active-session-per-user exposure as,
   * `helpers/t0207-route-matrix.ts`'s — see that file's `requestAs` doc
   * comment for the full reasoning). Sends the request; if the cached token
   * turns out to have been superseded (`401 SESSION_REVOKED`), discards it,
   * logs back in once, and retries the same request once with the fresh
   * token before giving up.
   */
  async function sendAuthed(slug: string, path: string, method: RouteCase['method'], body: Record<string, unknown> | undefined, hasBody: boolean) {
    const server = opts.getApp().server;
    async function attempt(token: string) {
      const req = request(server)[method](path).set('Authorization', `Bearer ${token}`);
      return hasBody ? req.send(body) : req.send();
    }

    const token = await tokenFor(slug);
    const res = await attempt(token);
    const isStaleSession = res.status === 401 && res.body?.error?.code === 'SESSION_REVOKED';
    if (!isStaleSession) return res;

    tokenCache.delete(slug);
    const freshToken = await login(slug);
    return attempt(freshToken);
  }

  for (const route of opts.routes) {
    describe(`T-0209 permission matrix — ${route.name} (requiredPermission: ${route.permKey})`, () => {
      it.each(SYSTEM_ROLES.map((r) => [r.slug, r.name] as const))('%s (%s)', async (slug) => {
        const scopeType: ScopeType = roleScope.get(slug)!;
        const holdsKey = permissionsForRole(slug).includes(route.permKey as never);
        const expected = !holdsKey ? 'forbidden' : route.containmentPasses(scopeType) ? 'success' : route.containmentFailOutcome;

        let path = route.path();
        if (route.needsFreshMembershipRow && expected === 'success') {
          const demo = opts.getDemo();
          const admin = opts.getAdminClient();
          const target = await admin.query<{ id: string }>(
            `INSERT INTO users (email, password_hash, full_name, status) VALUES ($1, 'x', $2, 'active') RETURNING id`,
            [`t0209-del-target-${slug}-${Date.now()}@test.local`, `Del target ${slug}`],
          );
          const inserted = await admin.query<{ id: string }>(
            `INSERT INTO company_memberships (user_id, company_id) VALUES ($1, $2) RETURNING id`,
            [target.rows[0]!.id, demo.companyAId],
          );
          path = `/api/v1/companies/${demo.companyAId}/memberships/${inserted.rows[0]!.id}`;
        }

        const res = await sendAuthed(slug, path, route.method, route.body?.(), Boolean(route.body));

        if (expected === 'success') {
          expect(res.status, `${slug}: expected success (${route.successStatus}), got ${res.status} ${JSON.stringify(res.body)}`).toBe(
            route.successStatus,
          );
        } else if (expected === 'forbidden') {
          expect(res.status, `${slug}: expected 403, got ${res.status} ${JSON.stringify(res.body)}`).toBe(403);
        } else {
          expect(res.status, `${slug}: expected 404, got ${res.status} ${JSON.stringify(res.body)}`).toBe(404);
        }
      });
    });
  }
}
