import type { FastifyInstance } from 'fastify';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { demoEmail, DEMO_PASSWORD } from './live-env.js';
import type { RouteCase } from './t0209-permission-routes.js';
import { permissionsForRole, SYSTEM_ROLES, type ScopeType } from '../../../src/db/seeds/permission-matrix.js';

const roleScope = new Map(SYSTEM_ROLES.map((r) => [r.slug, r.scopeType] as const));

/**
 * Runs the T-0209 permission matrix for one group of routes, logging in
 * EXACTLY ONCE per role (cached) rather than once per (role, route) pair —
 * `security.plugin.ts` registers `@fastify/rate-limit` at 100 req/min per
 * app instance with no per-route exclusion, and this suite is split into
 * three files (partners / ca-firms / members) specifically to stay
 * comfortably under that cap even with caching (16 logins + up to 4 routes x
 * 16 roles = 80 requests per file).
 */
export function runPermissionMatrix(opts: {
  getApp: () => FastifyInstance;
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
  async function sendAuthed(slug: string, path: string, method: RouteCase['method'], body: Record<string, unknown> | undefined, companyId: string | undefined) {
    const server = opts.getApp().server;
    async function attempt(token: string) {
      const req = request(server)[method](path).set('Authorization', `Bearer ${token}`);
      if (companyId) req.set('X-Company-Id', companyId);
      return body ? req.send(body) : req.send();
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
        const expected = !holdsKey ? 'forbidden' : route.containmentPasses(scopeType, slug) ? 'success' : route.containmentFailOutcome;

        const prepared = await route.prepare?.();
        const res = await sendAuthed(slug, prepared?.path ?? route.path(), route.method, prepared?.body ?? route.body?.(), route.companyId?.());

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
