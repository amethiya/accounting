import type { FastifyInstance } from 'fastify';
import type { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import './helpers/live-env.js';
import { createForeignFixtures, createScopedUser, FIXTURE_PASSWORD, type CreatedUser, type ForeignFixtures } from './helpers/t0209-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';

/** M46: the platform's view of its customers: firms, businesses, people, money and use. */
type Person = CreatedUser & { token: string };
let app: FastifyInstance;
let db: Client;
let fx: ForeignFixtures;
let superUser: Person;
let admin: Person;
let support: Person;
let finance: Person;
let partnerAdmin: Person;
let owner: Person;
let boss: Person;

const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

const signIn = (email: string) => request(app.server).post('/api/v1/auth/login').send({ email, password: FIXTURE_PASSWORD });
const call = (method: 'get' | 'post' | 'patch', path: string, who: Person, opts: { company?: string; body?: object } = {}) => {
  const req = request(app.server)[method](`/api/v1${path}`).set('Authorization', `Bearer ${who.token}`);
  if (opts.company) void req.set('X-Company-Id', opts.company);
  return opts.body ? req.send(opts.body) : req;
};
const person = async (tag: string, roleSlug: string, scopeType: 'platform' | 'partner' | 'ca_firm' | 'company', scopeId: string | null): Promise<Person> => {
  const user = await createScopedUser(db, { tag: `adm-${tag}-${run}`, roleSlug, scopeType, scopeId });
  const res = await signIn(user.email);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return { ...user, token: (res.body as { accessToken: string }).accessToken };
};
const firm = async (who: Person) => (await call('get', `/admin/firms/${fx.foreignCaFirmId}`, who)).body;

beforeAll(async () => {
  const pg = await import('pg');
  db = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await db.connect();
  const { buildApp } = await import('../../src/app.js');
  app = buildApp();
  await readyTestApp(app);
  fx = await createForeignFixtures(db, `adm-${run}`);
  await db.query(`INSERT INTO ca_firm_clients (ca_firm_id, company_id, partner_id, status) VALUES ($1, $2, $3, 'active') ON CONFLICT DO NOTHING`, [fx.foreignCaFirmId, fx.foreignCompanyId, fx.foreignPartnerId]);
  superUser = await person('super', 'super-admin', 'platform', null);
  admin = await person('admin', 'platform-admin', 'platform', null);
  support = await person('support', 'support-agent', 'platform', null);
  finance = await person('finance', 'billing-finance', 'platform', null);
  partnerAdmin = await person('partner', 'partner-admin', 'partner', fx.foreignPartnerId);
  owner = await person('owner', 'ca-owner', 'ca_firm', fx.foreignCaFirmId);
  boss = await person('boss', 'business-owner', 'company', fx.foreignCompanyId);
}, 60_000);

afterAll(async () => {
  await app.close();
  await db.end();
});

describe('who may look', () => {
  it('refuses a partner, a firm and a business, whatever keys they hold', async () => {
    for (const path of ['/admin/home', '/admin/firms', '/admin/businesses', '/admin/users', `/admin/firms/${fx.foreignCaFirmId}`]) {
      for (const who of [partnerAdmin, owner]) expect((await call('get', path, who)).status, path).toBe(403);
      expect((await call('get', path, boss, { company: fx.foreignCompanyId })).status, path).toBe(403);
    }
  });

  it('hides from each colleague what their role does not cover', async () => {
    const forSupport = await firm(support);
    expect(forSupport).toMatchObject({ visible: { plans: false, people: true, activity: false }, plan: null, lastActiveOn: null, health: null, usage: null, canChangeStatus: false });
    expect(forSupport.owner.email).toBe(owner.email);
    const forFinance = await firm(finance);
    expect(forFinance).toMatchObject({ visible: { plans: true, people: false, activity: false }, owner: null });
    expect((await call('get', '/admin/users', finance)).status).toBe(403);
    expect((await call('get', '/admin/usage', support)).status).toBe(403);
    expect((await call('get', '/admin/firms?health=quiet', support)).status).toBe(403);
    expect((await call('get', '/admin/home', support)).body.money).toBeNull();
  });
});

describe('accounting firms', () => {
  it('shows the size, the owner and that the firm is active, and finds it by name or owner', async () => {
    const detail = await firm(superUser);
    expect(detail).toMatchObject({ clientCount: 1, teamCount: 1, health: 'active', canChangeStatus: true });
    for (const search of [detail.name, owner.email]) {
      const list = await call('get', `/admin/firms?search=${encodeURIComponent(search)}`, superUser);
      expect(list.body.data.map((f: { id: string }) => f.id)).toEqual([fx.foreignCaFirmId]);
    }
  });

  it('tells a quiet firm from one that never started', async () => {
    const last = (sql: string) => db.query(`UPDATE users SET last_login_at = ${sql} WHERE id = $1`, [owner.userId]);
    await last("now() - interval '40 days'");
    expect((await firm(superUser)).health).toBe('quiet');
    await last('NULL');
    expect((await firm(superUser)).health).toBe('not_started');
    await last('now()');
  });

  it('shows the plan with the state billing works out', async () => {
    const plan = (await db.query<{ id: string; name: string }>(`SELECT id, name FROM plans WHERE audience = 'partner' AND owner_type = 'platform' LIMIT 1`)).rows[0]!;
    const sub = (
      await db.query<{ id: string }>(
        `INSERT INTO subscriptions (issuer_type, subject_type, partner_id, plan_id, status, trial_ends_at) VALUES ('platform', 'partner', $1, $2, 'trialing', now() + interval '3 days') RETURNING id`,
        [fx.foreignPartnerId, plan.id],
      )
    ).rows[0]!;
    expect((await firm(finance)).plan).toEqual({ subscriptionId: sub.id, planName: plan.name, state: 'trialing' });
    const home = (await call('get', '/admin/home', finance)).body;
    expect(home.attention.find((a: { kind: string }) => a.kind === 'trials_ending').count).toBeGreaterThanOrEqual(1);
    expect(home.attention.map((a: { kind: string }) => a.kind)).not.toContain('firms_quiet');
    expect(home.money.trials).toBeGreaterThanOrEqual(1);
    expect(home.busiestFirms).toBeNull();
    await db.query('DELETE FROM subscriptions WHERE id = $1', [sub.id]);
  });

  it('stops a firm from opening its clients, and not the clients themselves', async () => {
    const open = (who: Person) => call('get', '/masters/ledgers', who, { company: fx.foreignCompanyId });
    expect((await open(owner)).status).toBe(200);
    expect((await call('patch', `/ca-firms/${fx.foreignCaFirmId}`, admin, { body: { status: 'suspended' } })).status).toBe(200);
    expect((await firm(support)).health).toBe('suspended');
    expect((await open(owner)).status).toBe(403);
    expect((await open(boss)).status).toBe(200);
    // The firm's own desk is closed too, with the reason. The person can still read who they are and why nothing opens.
    const desk = () => request(app.server).get('/api/v1/practice/portal/month-list').set('Authorization', `Bearer ${owner.token}`).set('X-Scope', `ca_firm:${fx.foreignCaFirmId}`);
    const refused = await desk();
    expect([refused.status, refused.body.error.reason]).toEqual([403, 'TENANCY_FIRM_STOPPED']);
    const mine = await call('get', '/me/scopes', owner);
    expect(mine.status).toBe(200);
    expect((mine.body as { data: { scopeId: string; stopped?: boolean }[] }).data.find((s) => s.scopeId === fx.foreignCaFirmId)).toMatchObject({ stopped: true });
    await call('patch', `/ca-firms/${fx.foreignCaFirmId}`, admin, { body: { status: 'active' } });
    expect((await open(owner)).status).toBe(200);
    const opened = await desk();
    expect(opened.status, JSON.stringify(opened.body)).toBe(200);
  });
});

describe('charts on the home page', () => {
  it('adds up what was paid in each of twelve months, ending with what this month\'s tile says', async () => {
    const { money } = (await call('get', '/admin/home', finance)).body;
    expect(money.receivedByMonth).toHaveLength(12);
    expect(money.receivedByMonth.at(-1).amount).toBe(money.collectedThisMonth);
  });

  it('ranks accounting firms by what they saved in 30 days, only for those who may see use', async () => {
    const add = (day: string, changes: number) =>
      db.query(`INSERT INTO usage_daily (day, user_id, audience, ca_firm_id, area, changes) VALUES ((now() AT TIME ZONE 'Asia/Kolkata')::date - $1::int, $2, 'accountant', $3, $4, $5)`, [day, owner.userId, fx.foreignCaFirmId, 'sales', changes]);
    await add('1', 900_000);
    await add('29', 100_000);
    await add('30', 5);
    const top = (await call('get', '/admin/home', superUser)).body.busiestFirms[0];
    expect(top).toMatchObject({ id: fx.foreignCaFirmId, changes: 1_000_000 });
    expect(Object.keys(top).sort()).toEqual(['changes', 'id', 'name']);
    expect((await call('get', '/admin/home', support)).body.busiestFirms).toBeNull();
    await db.query('DELETE FROM usage_daily WHERE ca_firm_id = $1', [fx.foreignCaFirmId]);
  });
});

describe('businesses', () => {
  it('lists a firm\'s clients, and the ones without a firm', async () => {
    const mine = await call('get', `/admin/businesses?firmId=${fx.foreignCaFirmId}`, support);
    expect(mine.body.data).toHaveLength(1);
    expect(mine.body.data[0]).toMatchObject({ id: fx.foreignCompanyId, firm: { id: fx.foreignCaFirmId }, userCount: 1 });
    const alone = await call('get', '/admin/businesses?firmId=none&pageSize=200', support);
    expect(alone.body.data.every((b: { firm: unknown }) => b.firm === null)).toBe(true);
    expect(Object.keys(mine.body.data[0]).sort()).toEqual(['city', 'createdAt', 'firm', 'id', 'name', 'plan', 'status', 'userCount']);
  });
});

describe('everyone with a sign-in', () => {
  const find = async (who: Person, target: Person) => (await call('get', `/admin/users?search=${encodeURIComponent(target.email)}`, who)).body.data[0];

  it('says where a person works, and who may be managed', async () => {
    expect(await find(admin, owner)).toMatchObject({ kind: 'accountant', state: 'active', canManage: true, placeCount: 1, places: [{ scopeType: 'ca_firm', scopeId: fx.foreignCaFirmId }] });
    expect(await find(support, owner)).toMatchObject({ canManage: false });
    expect(await find(admin, support)).toMatchObject({ kind: 'platform', canManage: false });
    const team = await call('get', `/admin/users?firmId=${fx.foreignCaFirmId}`, admin);
    expect(team.body.data.map((u: { id: string }) => u.id)).toEqual([owner.userId]);
  });

  it('stops a sign-in at once, keeps the roles, and allows it again', async () => {
    const stopped = await call('post', `/admin/users/${boss.userId}/suspend`, admin);
    expect(stopped.status, JSON.stringify(stopped.body)).toBe(200);
    expect(stopped.body).toMatchObject({ state: 'suspended', placeCount: 1 });
    expect((await call('get', '/masters/ledgers', boss, { company: fx.foreignCompanyId })).status).toBe(401);
    expect((await signIn(boss.email)).status).toBe(401);
    // Asking twice changes nothing and is not written down twice.
    await call('post', `/admin/users/${boss.userId}/suspend`, admin);
    const logged = await db.query(`SELECT actor_user_id FROM audit_log WHERE action = 'auth.sign_in_stopped' AND entity_id = $1`, [boss.userId]);
    expect(logged.rows).toEqual([{ actor_user_id: admin.userId }]);

    expect((await call('post', `/admin/users/${boss.userId}/restore`, admin)).body.state).toBe('active');
    const back = await signIn(boss.email);
    expect(back.status).toBe(200);
    boss.token = back.body.accessToken;
  });

  it('unlocks an account and signs a person out of every device', async () => {
    await db.query("UPDATE users SET locked_until = now() + interval '10 minutes', failed_login_count = 5 WHERE id = $1", [boss.userId]);
    expect((await find(admin, boss)).state).toBe('locked');
    expect((await call('post', `/admin/users/${boss.userId}/unlock`, admin)).body.state).toBe('active');
    expect((await call('post', `/admin/users/${boss.userId}/sign-out`, admin)).status).toBe(200);
    expect((await call('get', '/masters/ledgers', boss, { company: fx.foreignCompanyId })).status).toBe(401);
    boss.token = (await signIn(boss.email)).body.accessToken;
  });

  it('never lets anyone act on the platform team, on themselves, or without the right', async () => {
    expect((await call('post', `/admin/users/${superUser.userId}/suspend`, admin)).body.error.reason).toBe('USERS_PLATFORM_STAFF_ELSEWHERE');
    expect((await call('post', `/admin/users/${admin.userId}/suspend`, admin)).status).toBe(409);
    expect((await call('post', `/admin/users/${boss.userId}/suspend`, support)).status).toBe(403);
    expect((await call('post', `/admin/users/${boss.userId}/suspend`, partnerAdmin)).status).toBe(403);
    expect((await call('post', '/admin/users/00000000-0000-4000-8000-000000000000/suspend', admin)).status).toBe(404);
  });
});

describe('what people use', () => {
  it('counts real requests by part of the app, and shows them for the firm and in total', async () => {
    const before = (await call('get', '/admin/usage?days=7', superUser)).body;
    await call('get', '/reports/catalog', owner, { company: fx.foreignCompanyId });
    const refused = await call('post', '/masters/parties', owner, { company: fx.foreignCompanyId, body: {} });
    expect([400, 422]).toContain(refused.status);
    await app.usageRecorder.flush();
    expect((await firm(superUser)).usage).toContainEqual({ area: 'reports', people: 1, changes: 0 });

    const after = (await call('get', '/admin/usage?days=7', superUser)).body;
    const of = (body: typeof after, area: string) => body.areas.find((a: { area: string }) => a.area === area);
    expect(of(after, 'reports').people).toBe(of(before, 'reports').people + 1);
    expect(of(after, 'masters').corrections).toBe(of(before, 'masters').corrections + 1);
    expect(after.trend).toHaveLength(7);
    expect(after.trend[6].people).toBeGreaterThanOrEqual(1);
    expect(after.since).not.toBeNull();
    // Counts only: no person can be read from the answer.
    expect(JSON.stringify(after)).not.toContain(owner.userId);
  });

  it('keeps the counts away from everyone but the platform', async () => {
    const pg = await import('pg');
    const appDb = new pg.Client({ connectionString: process.env['DATABASE_URL'] });
    await appDb.connect();
    expect((await appDb.query('SELECT count(*)::int AS n FROM usage_daily')).rows[0].n).toBe(0);
    await appDb.end();
  });
});
