
import { WEBSITE_LEAD_CONSENT_VERSION, WEBSITE_LEAD_RETENTION_MONTHS } from '@books/shared';
import type { FastifyInstance } from 'fastify';
import { randomInt, randomUUID } from 'node:crypto';
import type { Client, Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DEMO_PASSWORD, demoEmail } from './helpers/live-env.js';

/** T-5002: demo requests from the public website, against the live database (migrated and seeded). */
let app: FastifyInstance;
let owner: Client;
let pool: Pool;
let purgeExpired: (pool: Pool) => Promise<number>;
const tag = `t5002-${randomUUID().slice(0, 8)}`;
const tokens = new Map<string, string>();

/** The public limit is per address, so every test that submits uses its own. */
const newIp = () => `10.${randomInt(1, 255)}.${randomInt(1, 255)}.${randomInt(1, 255)}`;
const emailFor = (name: string) => `${name}.${tag}@example.test`;

const lead = (name: string, extra: Record<string, unknown> = {}) => ({
  name: `${name} ${tag}`,
  email: emailFor(name),
  audience: 'business',
  consent: true,
  consentVersion: WEBSITE_LEAD_CONSENT_VERSION,
  ...extra,
});

const submit = (payload: Record<string, unknown>, remoteAddress = newIp()) =>
  app.inject({ method: 'POST', url: '/api/v1/public/website-leads', payload, remoteAddress });

async function as(role: string, method: 'GET' | 'PATCH' | 'DELETE', path: string, payload?: Record<string, unknown>) {
  let token = tokens.get(role);
  if (!token) {
    const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: demoEmail(role), password: DEMO_PASSWORD }, remoteAddress: newIp() });
    token = login.json<{ accessToken: string }>().accessToken;
    tokens.set(role, token);
  }
  return app.inject({ method, url: `/api/v1/platform/website-leads${path}`, headers: { authorization: `Bearer ${token}` }, remoteAddress: newIp(), ...(payload ? { payload } : {}) });
}

async function stored(name: string) {
  const { rows } = await owner.query<{ id: string; phone: string | null; organisation: string | null; status: string; locale: string; consent_version: string }>(
    'SELECT id, phone, organisation, status, locale, consent_version FROM website_leads WHERE email = $1',
    [emailFor(name)],
  );
  return rows;
}

async function create(name: string, extra: Record<string, unknown> = {}): Promise<string> {
  expect((await submit(lead(name, extra))).statusCode).toBe(201);
  const id = (await stored(name))[0]?.id;
  if (!id) throw new Error('The request was not stored.');
  return id;
}

beforeAll(async () => {
  const pg = await import('pg');
  owner = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await owner.connect();
  ({ pool } = await import('../../src/db/client.js'));
  ({ purgeExpired } = await import('../../src/modules/website-leads/website-leads.service.js'));
  const { buildApp } = await import('../../src/app.js');
  app = buildApp();
  await app.ready();
}, 30_000);

afterAll(async () => {
  await owner.query('DELETE FROM website_leads WHERE email LIKE $1', [`%${tag}%`]);
  await app.close();
  await owner.end();
});

describe('POST /public/website-leads', () => {
  it('stores a request without a sign-in, and says only that it arrived', async () => {
    const response = await submit(lead('asha', { phone: '', organisation: '  Asha Traders ', locale: 'hi' }));
    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({ received: true });
    expect(await stored('asha')).toEqual([
      { id: expect.any(String), phone: null, organisation: 'Asha Traders', status: 'new', locale: 'hi', consent_version: WEBSITE_LEAD_CONSENT_VERSION },
    ]);
  });

  it.each([
    ['no consent', { consent: false }, 'consent'],
    ['a bad email', { email: 'nope' }, 'email'],
    ['a blank name', { name: '   ' }, 'name'],
    ['a bad phone', { phone: 'call me' }, 'phone'],
    ['a message that is too long', { message: 'x'.repeat(2001) }, 'message'],
  ])('refuses %s and names the field', async (_label, extra, field) => {
    const response = await submit(lead('refused', extra));
    expect(response.statusCode).toBe(400);
    expect(Object.keys(response.json<{ error: { fieldIssues: object } }>().error.fieldIssues)).toContain(field);
    expect(await stored('refused')).toEqual([]);
  });

  it('refuses fields a visitor must not set', async () => {
    expect((await submit(lead('refused', { status: 'closed' }))).statusCode).toBe(400);
  });

  it('answers a script that fills the hidden field as usual, and keeps nothing', async () => {
    expect((await submit(lead('bot', { website: 'https://spam.test' }))).statusCode).toBe(201);
    expect(await stored('bot')).toEqual([]);
  });

  it('stops the sixth request from one address, and still takes one from another', async () => {
    const ip = newIp();
    const codes: number[] = [];
    for (let i = 0; i < 6; i += 1) codes.push((await submit(lead(`many${i}`), ip)).statusCode);
    expect(codes).toEqual([201, 201, 201, 201, 201, 429]);
    expect((await submit(lead('other'))).statusCode).toBe(201);
  });
});

describe('platform staff', () => {
  it('needs a sign-in', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/v1/platform/website-leads' })).statusCode).toBe(401);
  });

  it.each(['business-owner', 'ca-owner', 'partner-admin'])('refuses %s', async (role) => {
    const id = await create(`secret-${role}`);
    expect((await as(role, 'GET', '')).statusCode).toBe(403);
    expect((await as(role, 'PATCH', `/${id}`, { status: 'closed' })).statusCode).toBe(403);
    expect((await as(role, 'DELETE', `/${id}`)).statusCode).toBe(403);
    expect((await stored(`secret-${role}`))[0]?.status).toBe('new');
  });

  it('finds, filters and pages through requests', async () => {
    await create('find-one', { organisation: `100% Cotton ${tag}` });
    await create('find-two');
    const search = async (query: string) => (await as('platform-admin', 'GET', `?${query}`)).json<{ data: { email: string }[]; total: number; totalPages: number }>();

    expect((await search(`search=${encodeURIComponent(`100% Cotton ${tag}`)}`)).data.map((l) => l.email)).toEqual([emailFor('find-one')]);
    // "%" is text to look for, not a wildcard.
    expect((await search(`search=${encodeURIComponent(`%${tag}%`)}`)).total).toBe(0);
    const page = await search(`search=find-&pageSize=1&page=2`);
    expect(page.data).toHaveLength(1);
    expect(page.total).toBeGreaterThanOrEqual(2);
    expect((await search(`status=closed&search=find-one.${tag}`)).total).toBe(0);
  });

  it('shows when a request will be deleted', async () => {
    await create('dated');
    const [found] = (await as('platform-admin', 'GET', `?search=dated.${tag}`)).json<{ data: { createdAt: string; deleteAfter: string }[] }>().data;
    const due = new Date(found!.createdAt);
    due.setUTCMonth(due.getUTCMonth() + WEBSITE_LEAD_RETENTION_MONTHS);
    expect(Math.abs(new Date(found!.deleteAfter).getTime() - due.getTime())).toBeLessThan(2 * 86_400_000);
  });

  it('moves a request along and deletes it, without personal details in the audit log', async () => {
    const id = await create('moved');
    const patched = await as('platform-admin', 'PATCH', `/${id}`, { status: 'contacted' });
    expect(patched.statusCode).toBe(200);
    expect(patched.json()).toMatchObject({ id, status: 'contacted' });
    expect((await as('platform-admin', 'PATCH', `/${id}`, { status: 'contacted' })).statusCode).toBe(200);
    expect((await as('platform-admin', 'PATCH', `/${id}`, { status: 'lost' })).statusCode).toBe(400);
    expect((await as('platform-admin', 'DELETE', `/${id}`)).statusCode).toBe(204);
    expect((await as('platform-admin', 'DELETE', `/${id}`)).statusCode).toBe(404);
    expect((await as('platform-admin', 'PATCH', `/${id}`, { status: 'closed' })).statusCode).toBe(404);

    const { rows } = await owner.query<{ row: string }>('SELECT to_jsonb(a)::text AS row FROM audit_log a WHERE entity_id = $1', [id]);
    // One change and one delete: setting the same status again records nothing.
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.row).join()).not.toContain(tag);
  });
});

describe('the database itself', () => {
  it('shows no rows to a session without platform scope, and lets it change none', async () => {
    const id = await create('hidden');
    expect((await pool.query('SELECT id FROM website_leads')).rows).toEqual([]);
    expect((await pool.query(`UPDATE website_leads SET status = 'closed' WHERE id = $1`, [id])).rowCount).toBe(0);
    expect((await pool.query('DELETE FROM website_leads WHERE id = $1', [id])).rowCount).toBe(0);
    expect(await stored('hidden')).toHaveLength(1);
  });

  it('deletes requests past the retention period and keeps newer ones', async () => {
    const age = (id: string, interval: string) => owner.query('UPDATE website_leads SET created_at = now() - $2::interval WHERE id = $1', [id, interval]);
    await age(await create('old'), `${WEBSITE_LEAD_RETENTION_MONTHS} months 1 day`);
    await age(await create('recent'), `${WEBSITE_LEAD_RETENTION_MONTHS} months -2 days`);
    expect(await purgeExpired(pool)).toBeGreaterThanOrEqual(1);
    expect(await stored('old')).toEqual([]);
    expect(await stored('recent')).toHaveLength(1);
  });
});
