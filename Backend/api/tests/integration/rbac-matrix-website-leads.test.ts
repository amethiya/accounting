import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';

import { DEMO_PASSWORD, demoEmail } from './helpers/live-env.js';

/**
 * T-5002: every seeded role against the website-leads routes. Not `runRouteMatrix`: that expects every holder of the
 * permission to get in, and these routes also need platform scope, so a firm or company holding `tasks.*` must get 403.
 */
const { buildApp } = await import('../../src/app.js');
const app: FastifyInstance = buildApp();
await app.ready();

afterAll(async () => {
  await app.close();
});

/** What each platform role may do; every other role may do nothing here. */
const ROLES: [role: string, view: boolean, edit: boolean][] = [
  ['super-admin', true, true],
  ['platform-admin', true, true],
  ['support-agent', true, true],
  ['billing-finance', false, false],
  ['partner-admin', false, false],
  ['partner-staff', false, false],
  ['ca-owner', false, false],
  ['ca-manager', false, false],
  ['ca-staff', false, false],
  ['article-intern', false, false],
  ['business-owner', false, false],
  ['accountant-manager', false, false],
  ['sales-user', false, false],
  ['store-user', false, false],
  ['data-entry-operator', false, false],
  ['auditor', false, false],
];

describe('website-leads routes by role', () => {
  it.each(ROLES)('%s: view %s, edit %s', async (role, view, edit) => {
    const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: demoEmail(role), password: DEMO_PASSWORD } });
    expect(login.statusCode).toBe(200);
    const headers = { authorization: `Bearer ${login.json<{ accessToken: string }>().accessToken}` };
    const url = '/api/v1/platform/website-leads';
    // A request that does not exist: 404 proves the caller got past every permission check.
    const missing = `${url}/${randomUUID()}`;
    expect((await app.inject({ method: 'GET', url, headers })).statusCode).toBe(view ? 200 : 403);
    expect((await app.inject({ method: 'PATCH', url: missing, headers, payload: { status: 'closed' } })).statusCode).toBe(edit ? 404 : 403);
    expect((await app.inject({ method: 'DELETE', url: missing, headers })).statusCode).toBe(edit ? 404 : 403);
  });
});
