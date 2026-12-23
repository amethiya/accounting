import type { FastifyInstance } from 'fastify';
import type { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// First: this file sends more requests than one app instance's default limit allows.
import './helpers/files-env.js';
import { demoEmail, DEMO_PASSWORD } from './helpers/live-env.js';
import { createScopedUser, loadDemoIds, type DemoIds } from './helpers/t0209-fixtures.js';
import { buildMemberRoutes } from './helpers/t0209-permission-routes.js';
import { runPermissionMatrix } from './helpers/t0209-permission-runner.js';
import { readyTestApp } from './helpers/test-app.js';

/**
 * T-0702: who may use the company member routes, across all 16 seeded roles,
 * plus the rules that hold whatever key the caller has. These routes replaced
 * T-0209's `/companies/:id/memberships`.
 */

let app: FastifyInstance;
let adminClient: Client;
let demo: DemoIds;

/** A throwaway Company A user holding `sales-user`; `deactivated` ends that role and remembers it, as the API does. */
async function newMember(state: 'active' | 'deactivated'): Promise<{ userId: string; roleId: string }> {
  const user = await createScopedUser(adminClient, { tag: `member-${state}`, roleSlug: 'sales-user', scopeType: 'company', scopeId: demo.companyAId });
  const role = await adminClient.query<{ id: string }>(`SELECT id FROM roles WHERE slug = 'sales-user' AND partner_id IS NULL`);
  const roleId = role.rows[0]!.id;
  if (state === 'deactivated') {
    await adminClient.query(`DELETE FROM user_role_assignments WHERE user_id = $1`, [user.userId]);
    await adminClient.query(
      `INSERT INTO company_memberships (user_id, company_id, status, deactivated_at, previous_role_ids) VALUES ($1, $2, 'deactivated', now(), $3)`,
      [user.userId, demo.companyAId, [roleId]],
    );
  }
  return { userId: user.userId, roleId };
}

beforeAll(async () => {
  const pg = await import('pg');
  adminClient = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await adminClient.connect();
  demo = await loadDemoIds(adminClient);

  const { buildApp } = await import('../../src/app.js');
  app = buildApp();
  await readyTestApp(app);
}, 30_000);

afterAll(async () => {
  await app.close();
  await adminClient.end();
});

runPermissionMatrix({
  getApp: () => app,
  routes: buildMemberRoutes(() => demo, newMember),
});

describe('T-0702: company member rules', () => {
  async function tokenOf(slug: string): Promise<string> {
    const res = await request(app.server).post('/api/v1/auth/login').send({ email: demoEmail(slug), password: DEMO_PASSWORD });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.accessToken as string;
  }
  function call(token: string, method: 'get' | 'post' | 'put' | 'delete', path: string, body?: Record<string, unknown>) {
    const req = request(app.server)[method](`/api/v1/companies/${demo.companyAId}${path}`);
    return req.set('Authorization', `Bearer ${token}`).set('X-Company-Id', demo.companyAId).send(body);
  }
  async function userId(slug: string): Promise<string> {
    const res = await adminClient.query<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [demoEmail(slug)]);
    return res.rows[0]!.id;
  }

  it('an accountant admitted through their CA firm is told the client manages its own users', async () => {
    const res = await call(await tokenOf('ca-owner'), 'get', '/members');
    expect(res.status).toBe(403);
    expect(res.body.error.reason).toBe('USERS_MANAGED_BY_CLIENT');
  });

  it('someone who is not a member of the company is 404 for every change', async () => {
    const token = await tokenOf('business-owner');
    const stranger = await userId('ca-owner');
    const { roleId } = await newMember('active');
    for (const [method, path, body] of [
      ['get', `/members/${stranger}`, undefined],
      ['put', `/members/${stranger}/roles`, { roleIds: [roleId] }],
      ['post', `/members/${stranger}/deactivate`, undefined],
      ['post', `/members/${stranger}/reactivate`, {}],
    ] as const) {
      const res = await call(token, method, path, body);
      expect(res.status, `${method} ${path}: ${JSON.stringify(res.body)}`).toBe(404);
    }
  });

  it('you cannot deactivate yourself', async () => {
    const res = await call(await tokenOf('business-owner'), 'post', `/members/${await userId('business-owner')}/deactivate`);
    expect(res.status).toBe(409);
    expect(res.body.error.reason).toBe('USERS_CANNOT_DEACTIVATE_SELF');
  });

  it('deactivating removes the roles and remembers them; reactivating brings the same roles back', async () => {
    const token = await tokenOf('business-owner');
    const target = await newMember('active');
    const off = await call(token, 'post', `/members/${target.userId}/deactivate`);
    expect(off.body).toMatchObject({ memberStatus: 'deactivated', roles: [], previousRoles: [{ roleId: target.roleId }] });
    expect((await call(token, 'post', `/members/${target.userId}/deactivate`)).status).toBe(409);
    const on = await call(token, 'post', `/members/${target.userId}/reactivate`, {});
    expect(on.body).toMatchObject({ memberStatus: 'active', roles: [{ roleId: target.roleId }], skippedRoleIds: [] });
  });

  it('the older /memberships addresses are gone', async () => {
    const token = await tokenOf('business-owner');
    for (const method of ['get', 'post'] as const) {
      const res = await call(token, method, '/memberships', method === 'post' ? { userId: await userId('ca-owner') } : undefined);
      expect([403, 404]).toContain(res.status);
      if (res.status === 403) expect(res.body.error.reason).toBe('RBAC_ROUTE_UNDECLARED');
    }
  });
});
