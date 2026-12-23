import type { FastifyInstance } from 'fastify';
import type { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import './helpers/live-env.js';
import { addSecondAssignment, createForeignFixtures, createScopedUser, FIXTURE_PASSWORD, type CreatedUser, type ForeignFixtures } from './helpers/t0209-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';

/** M45/M46: the platform's own staff, and support reading a company's books only with its consent. */
let app: FastifyInstance;
let db: Client;
let hashToken: (token: string) => string;
let generateInvitationToken: () => string;
let superUser: CreatedUser & { token: string };
let adminUser: CreatedUser & { token: string };
let superToken: string;
let adminToken: string;
let fx: ForeignFixtures;
let support: CreatedUser & { token: string };
let boss: CreatedUser & { token: string };
let caOwnerToken: string;
let partnerAdminToken: string;

const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const NEW_PASSWORD = 'Platform@Staff98765';

async function login(email: string, password: string): Promise<string> {
  const res = await request(app.server).post('/api/v1/auth/login').send({ email, password });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return (res.body as { accessToken: string }).accessToken;
}

function call(method: 'get' | 'post' | 'put' | 'patch', path: string, token: string, opts: { scope?: string; company?: string; body?: object } = {}) {
  const req = request(app.server)[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`);
  if (opts.scope) void req.set('X-Scope', opts.scope);
  if (opts.company) void req.set('X-Company-Id', opts.company);
  return opts.body ? req.send(opts.body) : req;
}

const person = async (tag: string, roleSlug: string, scopeType: 'platform' | 'partner' | 'ca_firm' | 'company', scopeId: string | null) => {
  const user = await createScopedUser(db, { tag: `m46-${tag}-${run}`, roleSlug, scopeType, scopeId });
  return { ...user, token: await login(user.email, FIXTURE_PASSWORD) };
};
const ask = (token: string, companyId: string) => call('post', '/admin/support-access', token, { body: { companyId, reason: 'The GST report looks wrong' } });
const answer = (token: string, companyId: string, id: string, action: 'approve' | 'decline' | 'end') =>
  call('post', `/companies/${companyId}/support-access/${id}/${action}`, token, { company: companyId });
const readLedgers = (token: string, companyId: string) => call('get', '/masters/ledgers', token, { company: companyId });

beforeAll(async () => {
  const pg = await import('pg');
  db = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await db.connect();
  ({ hashToken, generateInvitationToken } = await import('../../src/lib/tokens.js'));
  const { buildApp } = await import('../../src/app.js');
  app = buildApp();
  await readyTestApp(app);
  fx = await createForeignFixtures(db, `m46-${run}`);
  await db.query(`INSERT INTO ca_firm_clients (ca_firm_id, company_id, partner_id, status) VALUES ($1, $2, $3, 'active') ON CONFLICT DO NOTHING`, [fx.foreignCaFirmId, fx.foreignCompanyId, fx.foreignPartnerId]);
  // Own accounts: signing in as a demo user would end the session another suite is using.
  superUser = await person('super', 'super-admin', 'platform', null);
  adminUser = await person('admin', 'platform-admin', 'platform', null);
  superToken = superUser.token;
  adminToken = adminUser.token;
  support = await person('support', 'support-agent', 'platform', null);
  caOwnerToken = (await person('ca', 'ca-owner', 'ca_firm', fx.foreignCaFirmId)).token;
  partnerAdminToken = (await person('partner', 'partner-admin', 'partner', fx.foreignPartnerId)).token;
}, 60_000);

afterAll(async () => {
  await app.close();
  await db.end();
});

describe('platform staff', () => {
  const roleId = async (slug: string) => (await db.query<{ id: string }>(`SELECT id FROM roles WHERE slug = $1 AND partner_id IS NULL`, [slug])).rows[0]!.id;
  const invite = async (token: string, slug: string, tag: string) =>
    call('post', '/platform/invitations', token, { body: { email: `staff-${tag}-${run}@test.local`, fullName: 'Ravi Kumar', phone: '9876543210', roleIds: [await roleId(slug)] } });

  it('invites a colleague, who joins, is removed and comes back', async () => {
    const invited = await invite(adminToken, 'support-agent', 'joins');
    expect(invited.status, JSON.stringify(invited.body)).toBe(201);
    expect(invited.body).toMatchObject({ scopeType: 'platform', scopeId: null, status: 'pending' });
    expect(invited.body.scopeName).not.toBe('');
    expect((await invite(adminToken, 'support-agent', 'joins')).status).toBe(409);

    const token = generateInvitationToken();
    await db.query('UPDATE user_invitations SET token_hash = $2 WHERE id = $1', [invited.body.id, hashToken(token)]);
    const lookup = await request(app.server).post('/api/v1/auth/invitations/lookup').send({ token });
    expect(lookup.status).toBe(200);
    expect(lookup.body.scopeType).toBe('platform');
    const accepted = await request(app.server).post('/api/v1/auth/invitations/accept').send({ token, password: NEW_PASSWORD });
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
    expect(accepted.body.defaultScope).toEqual({ scopeType: 'platform', scopeId: null });
    expect(accepted.body.permissions).toContain('tasks.create');

    const list = await call('get', `/platform/members?search=staff-joins-${run}`, adminToken);
    expect(list.body.data).toHaveLength(1);
    const userId = list.body.data[0].userId as string;
    const gone = await call('post', `/platform/members/${userId}/deactivate`, adminToken);
    expect(gone.status, JSON.stringify(gone.body)).toBe(200);
    expect(gone.body.memberStatus).toBe('deactivated');
    expect((await call('get', '/platform/members', accepted.body.accessToken)).status).not.toBe(200);
    const back = await call('post', `/platform/members/${userId}/reactivate`, adminToken, { body: {} });
    expect(back.status, JSON.stringify(back.body)).toBe(200);
    expect(back.body.roles.map((r: { slug: string }) => r.slug)).toEqual(['support-agent']);
  });

  it('never lets anyone hand out or remove more than they hold, or change themselves', async () => {
    expect((await invite(adminToken, 'super-admin', 'too-strong')).status).toBe(403);
    expect((await call('post', `/platform/members/${superUser.userId}/deactivate`, adminToken)).status).toBe(403);
    const self = await call('put', `/platform/members/${superUser.userId}/roles`, superToken, { body: { roleIds: [await roleId('platform-admin')] } });
    expect(self.status).toBe(409);
    expect((await call('post', `/platform/members/${adminUser.userId}/deactivate`, adminToken)).status).toBe(409);
  });

  it('is closed to partners and support cannot change it', async () => {
    expect((await call('get', '/platform/members', partnerAdminToken)).status).toBe(404);
    expect((await invite(partnerAdminToken, 'support-agent', 'partner')).status).toBe(404);
    expect((await call('get', '/platform/members', support.token)).status).toBe(200);
    expect((await invite(support.token, 'support-agent', 'by-support')).status).toBe(403);
  });
});

describe('support access before the company has its own people', () => {
  it('lets the accounting firm answer, but never the partner or the platform', async () => {
    const asked = await ask(support.token, fx.foreignCompanyId);
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    expect((await answer(partnerAdminToken, fx.foreignCompanyId, asked.body.id, 'approve')).status).toBe(403);
    expect((await answer(superToken, fx.foreignCompanyId, asked.body.id, 'approve')).status).toBe(403);
    expect((await answer(caOwnerToken, fx.foreignCompanyId, asked.body.id, 'decline')).status).toBe(200);
  });
});

describe('support access with consent', () => {
  beforeAll(async () => {
    boss = await person('boss', 'business-owner', 'company', fx.foreignCompanyId);
  });

  it('opens the books read-only after the company approves, records every look, and closes at once', async () => {
    const companyId = fx.foreignCompanyId;
    expect((await readLedgers(support.token, companyId)).status).toBe(403);

    const asked = await ask(support.token, companyId);
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    expect(asked.body).toMatchObject({ state: 'requested', isMine: true });
    expect((await ask(support.token, companyId)).status).toBe(409);
    expect((await readLedgers(support.token, companyId)).status).toBe(403);

    // The firm no longer answers now that the company has its own administrator.
    expect((await answer(caOwnerToken, companyId, asked.body.id, 'approve')).status).toBe(403);
    const seen = await call('get', `/companies/${companyId}/support-access?show=open`, boss.token, { company: companyId });
    expect(seen.body).toMatchObject({ canDecide: true, total: 1 });
    expect(seen.body.data[0].reason).toBe('The GST report looks wrong');

    const approved = await answer(boss.token, companyId, asked.body.id, 'approve');
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect(approved.body.state).toBe('active');
    const hours = (Date.parse(approved.body.expiresAt) - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(23.9);
    expect(hours).toBeLessThanOrEqual(24);

    expect((await readLedgers(support.token, companyId)).status).toBe(200);
    const mine = await call('get', '/me/permissions', support.token, { company: companyId });
    expect(mine.body.supportAccess.expiresAt).toBe(approved.body.expiresAt);
    expect(mine.body.permissions).toContain('sales.view');
    expect(mine.body.permissions.filter((k: string) => /^(sales|accounting|reports|audit)\./.test(k) && !k.endsWith('.view'))).toEqual([]);

    // Read-only, this person only, this company only.
    expect((await call('post', '/masters/ledgers', support.token, { company: companyId, body: { name: 'x' } })).status).toBe(403);
    const colleague = await person('colleague', 'support-agent', 'platform', null);
    expect((await readLedgers(colleague.token, companyId)).status).toBe(403);
    const other = await createForeignFixtures(db, `m46b-${run}`);
    expect((await readLedgers(support.token, other.foreignCompanyId)).status).toBe(403);

    const { rows } = await db.query<{ action: string; summary: { path?: string } }>(
      `SELECT action, summary FROM audit_log WHERE company_id = $1 AND entity_id = $2 ORDER BY occurred_at`,
      [companyId, asked.body.id],
    );
    expect(rows.map((r) => r.action)).toEqual(['support.access_requested', 'support.access_approved', 'support.books_viewed']);
    expect(rows[2]!.summary.path).toBe('/api/v1/masters/ledgers');

    expect((await answer(boss.token, companyId, asked.body.id, 'end')).status).toBe(200);
    expect((await readLedgers(support.token, companyId)).status).toBe(403);
    expect((await answer(boss.token, companyId, asked.body.id, 'end')).status).toBe(409);
  });

  it('closes by itself when the time is up', async () => {
    const asked = await ask(support.token, fx.foreignCompanyId);
    await answer(boss.token, fx.foreignCompanyId, asked.body.id, 'approve');
    expect((await readLedgers(support.token, fx.foreignCompanyId)).status).toBe(200);
    await db.query(`UPDATE support_accesses SET decided_at = now() - interval '25 hours', expires_at = now() - interval '1 hour' WHERE id = $1`, [asked.body.id]);
    expect((await readLedgers(support.token, fx.foreignCompanyId)).status).toBe(403);
    const list = await call('get', '/admin/support-access?pageSize=100', support.token);
    expect(list.body.data.find((a: { id: string }) => a.id === asked.body.id).state).toBe('expired');
  });

  it('an unanswered request runs out and does not block a new one; only the asker withdraws', async () => {
    const old = await ask(support.token, fx.foreignCompanyId);
    await db.query(`UPDATE support_accesses SET requested_at = now() - interval '8 days' WHERE id = $1`, [old.body.id]);
    expect((await answer(boss.token, fx.foreignCompanyId, old.body.id, 'approve')).status).toBe(409);
    const fresh = await ask(support.token, fx.foreignCompanyId);
    expect(fresh.status, JSON.stringify(fresh.body)).toBe(201);
    expect((await call('post', `/admin/support-access/${fresh.body.id}/end`, superToken)).status).toBe(403);
    const withdrawn = await call('post', `/admin/support-access/${fresh.body.id}/end`, support.token);
    expect(withdrawn.body.state).toBe('withdrawn');
  });

  it('nobody approves their own request', async () => {
    const both = await createScopedUser(db, { tag: `m46-both-${run}`, roleSlug: 'support-agent', scopeType: 'platform', scopeId: null });
    await addSecondAssignment(db, both.userId, 'business-owner', 'company', fx.foreignCompanyId);
    const token = await login(both.email, FIXTURE_PASSWORD);
    const asked = await call('post', '/admin/support-access', token, { scope: 'platform', body: { companyId: fx.foreignCompanyId, reason: 'Mine' } });
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    expect((await answer(token, fx.foreignCompanyId, asked.body.id, 'approve')).status).toBe(403);
  });

  it('billing staff cannot ask', async () => {
    const billing = await person('billing', 'billing-finance', 'platform', null);
    expect((await ask(billing.token, fx.foreignCompanyId)).status).toBe(403);
  });
});
