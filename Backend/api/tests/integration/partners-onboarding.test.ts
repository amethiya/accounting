import type { FastifyInstance } from 'fastify';
import type { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { demoEmail, DEMO_PASSWORD } from './helpers/live-env.js';
import { createForeignFixtures, createScopedUser, FIXTURE_PASSWORD, type ForeignFixtures } from './helpers/t0209-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';

/** M44 stage 1: onboarding, the owner's double invitation, partner staff, isolation, bulk client add. */
let app: FastifyInstance;
let db: Client;
let hashToken: (token: string) => string;
let generateInvitationToken: () => string;
let foreign: ForeignFixtures;
let superToken: string;
let owner: { token: string; partnerId: string; firmId: string; slug: string };

const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const PASSWORD = 'Partner@Owner98765';

async function login(email: string, password: string): Promise<string> {
  const res = await request(app.server).post('/api/v1/auth/login').send({ email, password });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return (res.body as { accessToken: string }).accessToken;
}

function call(method: 'get' | 'post' | 'patch', path: string, token: string, scope?: string, body?: object) {
  const req = request(app.server)[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`);
  if (scope) void req.set('X-Scope', scope);
  return body ? req.send(body) : req;
}

/** The raw token is only ever e-mailed, so the test swaps in one it knows. */
async function acceptInvitation(invitationId: string) {
  const token = generateInvitationToken();
  await db.query('UPDATE user_invitations SET token_hash = $2 WHERE id = $1', [invitationId, hashToken(token)]);
  return request(app.server).post('/api/v1/auth/invitations/accept').send({ token, password: PASSWORD });
}

const onboardBody = (slug: string) => ({
  name: `Sharma ${slug}`,
  slug,
  brandName: 'Sharma Books',
  owner: { email: `owner-${slug}@test.local`, fullName: 'Asha Sharma', phone: '9876543210' },
});

beforeAll(async () => {
  const pg = await import('pg');
  db = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await db.connect();
  foreign = await createForeignFixtures(db, `m44-${run}`);
  ({ hashToken, generateInvitationToken } = await import('../../src/lib/tokens.js'));
  const { buildApp } = await import('../../src/app.js');
  app = buildApp();
  await readyTestApp(app);
  superToken = await login(demoEmail('super-admin'), DEMO_PASSWORD);

  const slug = `sharma-${run}`;
  const res = await call('post', '/admin/partners/onboard', superToken, undefined, onboardBody(slug));
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const accepted = await acceptInvitation(res.body.invitationId);
  expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
  owner = { token: accepted.body.accessToken, partnerId: res.body.partnerId, firmId: res.body.caFirmId, slug };
}, 60_000);

afterAll(async () => {
  await app.close();
  await db.end();
});

describe('onboarding', () => {
  it('gives the owner both roles, and only on their own partner and firm', async () => {
    const { rows } = await db.query(
      `SELECT r.slug, a.scope_type, a.scope_id FROM user_role_assignments a JOIN roles r ON r.id = a.role_id JOIN users u ON u.id = a.user_id
        WHERE u.email = $1 ORDER BY r.slug`,
      [`owner-${owner.slug}@test.local`],
    );
    expect(rows).toEqual([
      { slug: 'ca-owner', scope_type: 'ca_firm', scope_id: owner.firmId },
      { slug: 'partner-admin', scope_type: 'partner', scope_id: owner.partnerId },
    ]);
    const detail = await call('get', `/admin/partners/${owner.partnerId}`, superToken);
    expect(detail.status).toBe(200);
    expect(detail.body).toMatchObject({ slug: owner.slug, setup: { ownerJoined: true, brandCustomised: false, hasClients: false }, canChangeStatus: true, brand: { name: 'Sharma Books' } });
    expect(detail.body.firms).toHaveLength(1);
  });

  it('refuses a taken or reserved address and leaves nothing behind', async () => {
    const taken = await call('post', '/admin/partners/onboard', superToken, undefined, { ...onboardBody(owner.slug), name: `Second ${run}` });
    expect(taken.status).toBe(409);
    const count = await db.query('SELECT 1 FROM ca_firms WHERE name = $1', [`Second ${run}`]);
    expect(count.rowCount).toBe(0);
    for (const slug of [owner.slug, 'admin']) {
      const check = await call('get', `/admin/partners/slug-check?slug=${slug}`, superToken);
      expect(check.body.available, slug).toBe(false);
    }
    expect((await call('get', `/admin/partners/slug-check?slug=free-${run}`, superToken)).body.available).toBe(true);
  });

  it('gives the partner its plan in the same step, and creates nothing when that plan is not on sale', async () => {
    const add = async (status: string) =>
      (await db.query<{ id: string }>("INSERT INTO plans (owner_type, code, name, audience, billing_cycle, base_price, trial_days, status) VALUES ('platform', $1, 'Firm plan', 'partner', 'month', 900, 14, $2) RETURNING id", [`onb-${status}-${run}`, status])).rows[0]!.id;
    const refused = await call('post', '/admin/partners/onboard', superToken, undefined, { ...onboardBody(`noplan-${run}`), plan: { planId: await add('draft'), start: 'trial' } });
    expect(refused.body.error?.reason, JSON.stringify(refused.body)).toBe('PLAN_NOT_AVAILABLE');
    expect((await db.query('SELECT 1 FROM partners WHERE slug = $1', [`noplan-${run}`])).rowCount).toBe(0);

    const planId = await add('active');
    const done = await call('post', '/admin/partners/onboard', superToken, undefined, { ...onboardBody(`plan-${run}`), plan: { planId, start: 'bill_now' } });
    expect(done.status, JSON.stringify(done.body)).toBe(201);
    const { rows } = await db.query('SELECT s.status, i.total::text FROM subscriptions s JOIN billing_invoices i ON i.subscription_id = s.id WHERE s.partner_id = $1', [done.body.partnerId]);
    expect(rows).toEqual([{ status: 'active', total: '900.00' }]);
  });

  it('an invalid owner creates no partner', async () => {
    const slug = `rollback-${run}`;
    const res = await call('post', '/admin/partners/onboard', superToken, undefined, { ...onboardBody(slug), owner: { ...onboardBody(slug).owner, phone: '12' } });
    expect(res.status).toBe(400);
    expect((await db.query('SELECT 1 FROM partners WHERE slug = $1', [slug])).rowCount).toBe(0);
  });

  it('is refused to a platform admin (holds fewer permissions than an owner gets) and to a partner', async () => {
    const platformAdmin = await login(demoEmail('platform-admin'), DEMO_PASSWORD);
    expect((await call('get', '/admin/partners', platformAdmin)).body.canOnboard).toBe(false);
    expect((await call('post', '/admin/partners/onboard', platformAdmin, undefined, onboardBody(`x-${run}`))).status).toBe(403);
    expect((await call('post', '/admin/partners/onboard', owner.token, `partner:${owner.partnerId}`, onboardBody(`y-${run}`))).status).toBe(403);
  });
});

describe('a partner sees only itself', () => {
  it('list, detail, people and status', async () => {
    const scope = `partner:${owner.partnerId}`;
    const list = await call('get', '/admin/partners', owner.token, scope);
    expect(list.body.data.map((p: { id: string }) => p.id)).toEqual([owner.partnerId]);
    expect(list.body.total).toBe(1);
    expect((await call('get', `/admin/partners/${owner.partnerId}`, owner.token, scope)).status).toBe(200);
    expect((await call('get', `/admin/partners/${foreign.foreignPartnerId}`, owner.token, scope)).status).toBe(404);
    expect([403, 404]).toContain((await call('get', `/partners/${foreign.foreignPartnerId}/members`, owner.token, scope)).status);
    expect([403, 404]).toContain((await call('get', `/partners/${foreign.foreignPartnerId}/invitations`, owner.token, scope)).status);
    expect((await call('patch', `/partners/${owner.partnerId}`, owner.token, scope, { name: 'Sharma Renamed' })).status).toBe(200);
    expect((await call('patch', `/partners/${owner.partnerId}`, owner.token, scope, { status: 'suspended' })).status).toBe(403);
  });

  it('acting for the CA firm shows no partner, not even their own', async () => {
    const scope = `ca_firm:${owner.firmId}`;
    expect((await call('get', '/admin/partners', owner.token, scope)).body).toMatchObject({ data: [], total: 0, canOnboard: false });
    expect((await call('get', `/admin/partners/${owner.partnerId}`, owner.token, scope)).status).toBe(404);
    expect((await call('post', '/admin/partners/onboard', owner.token, scope, onboardBody(`z-${run}`))).status).toBe(403);
  });
});

describe('partner staff', () => {
  it('the owner invites staff, who join the partner only; a foreign partner admin cannot see them', async () => {
    const scope = `partner:${owner.partnerId}`;
    const roles = await call('get', `/partners/${owner.partnerId}/assignable-roles`, owner.token, scope);
    expect(roles.status, JSON.stringify(roles.body)).toBe(200);
    const staff = (roles.body as { roleId: string; slug: string; assignable: boolean }[]).find((r) => r.slug === 'partner-staff')!;
    expect(staff.assignable).toBe(true);
    const invited = await call('post', `/partners/${owner.partnerId}/invitations`, owner.token, scope, {
      email: `staff-${run}@test.local`, fullName: 'Ravi', phone: '9876543211', roleIds: [staff.roleId],
    });
    expect(invited.status, JSON.stringify(invited.body)).toBe(201);
    const accepted = await acceptInvitation(invited.body.id);
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
    const { rows } = await db.query(`SELECT a.scope_type, a.scope_id FROM user_role_assignments a JOIN users u ON u.id = a.user_id WHERE u.email = $1`, [`staff-${run}@test.local`]);
    expect(rows).toEqual([{ scope_type: 'partner', scope_id: owner.partnerId }]);
    const members = await call('get', `/partners/${owner.partnerId}/members`, owner.token, scope);
    expect(members.body.data).toHaveLength(2);

    const other = await createScopedUser(db, { tag: 'm44', roleSlug: 'partner-admin', scopeType: 'partner', scopeId: foreign.foreignPartnerId });
    const otherToken = await login(other.email, FIXTURE_PASSWORD);
    expect([403, 404]).toContain((await call('get', `/partners/${owner.partnerId}/members`, otherToken)).status);
    expect((await call('post', `/ca-firms/${owner.firmId}/clients/bulk`, otherToken, undefined, { dryRun: true, rows: [{ name: 'Peek' }] })).status).toBeGreaterThanOrEqual(403);
  });
});

describe('adding many clients', () => {
  const path = () => `/ca-firms/${owner.firmId}/clients/bulk`;
  const scope = () => `partner:${owner.partnerId}`;

  it('fills state and PAN from the GSTIN, and flags values that disagree with it', async () => {
    const gstin = '27AAPFU0939F1ZV';
    const res = await call('post', path(), owner.token, scope(), {
      dryRun: true,
      rows: [{ name: 'Filled', gstin: gstin.toLowerCase() }, { name: 'Same number', gstin }, { name: 'Wrong state', stateCode: '29', gstin: '27AAPFU0939F1ZV' }, { name: 'Wrong PAN', pan: 'ABCDE1234F', gstin }],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.rows[0]).toMatchObject({ gstin, pan: 'AAPFU0939F', stateCode: '27', issues: [] });
    expect(res.body.rows[1].issues).toEqual([{ field: 'gstin', code: 'ALREADY_EXISTS' }]);
    expect(res.body.rows[2].issues).toContainEqual({ field: 'stateCode', code: 'GSTIN_STATE_MISMATCH' });
    expect(res.body.rows[3].issues).toContainEqual({ field: 'pan', code: 'PAN_INVALID' });
  });

  it('reports row problems, creates nothing until all are clean, then creates all', async () => {
    const bad = { rows: [{ name: 'Alpha' }, { name: 'alpha' }, { name: '' }, { name: 'Beta', gstin: 'NOPE' }] };
    const dry = await call('post', path(), owner.token, scope(), { dryRun: true, ...bad });
    expect(dry.status, JSON.stringify(dry.body)).toBe(200);
    expect(dry.body.rows.map((r: { issues: unknown[] }) => r.issues.length)).toEqual([0, 1, 1, 1]);
    const refused = await call('post', path(), owner.token, scope(), { dryRun: false, ...bad });
    expect(refused.status).toBe(422);
    expect((await db.query('SELECT 1 FROM companies WHERE ca_firm_id = $1', [owner.firmId])).rowCount).toBe(0);

    const rows = Array.from({ length: 25 }, (_, i) => ({ name: `Client ${i}`, stateCode: '7' }));
    const done = await call('post', path(), owner.token, scope(), { dryRun: false, rows });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(done.body.created).toBe(25);
    const stored = await db.query('SELECT DISTINCT partner_id, state_code FROM companies WHERE ca_firm_id = $1', [owner.firmId]);
    expect(stored.rows).toEqual([{ partner_id: owner.partnerId, state_code: '07' }]);
    const again = await call('post', path(), owner.token, scope(), { dryRun: true, rows: rows.slice(0, 1) });
    expect(again.body.rows[0].issues).toHaveLength(1);
    const detail = await call('get', `/admin/partners/${owner.partnerId}`, owner.token, scope());
    expect(detail.body.activeClientCount).toBe(25);
  }, 60_000);
});
