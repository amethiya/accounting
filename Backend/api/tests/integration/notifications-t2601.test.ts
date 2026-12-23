import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import './helpers/live-env.js';
import { DEMO_PASSWORD, demoEmail } from './helpers/live-env.js';
import type * as NotificationsService from '../../src/modules/notifications/notifications.service.js';
import type { AlertDraft } from '../../src/modules/notifications/notifications.types.js';
import type * as TenancyService from '../../src/modules/tenancy/tenancy.service.js';

/** T-2601 against the real database: ownership, repeats, choices, lost access and the email hand-over. */
describe('T-2601 alerts', () => {
  let app: FastifyInstance;
  let pool: Pool;
  let service: typeof NotificationsService;
  let tenancy: typeof TenancyService;
  const run = randomUUID();
  let owner: { id: string; auth: string };
  let sales: { id: string; auth: string };
  let companyId: string;
  let foreignCompanyId: string;

  async function platform<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await tenancy.openJobPlatformSession(client);
      const out = await work(client);
      await client.query('COMMIT');
      return out;
    } finally {
      client.release();
    }
  }

  async function signIn(slug: string): Promise<{ id: string; auth: string }> {
    const res = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: demoEmail(slug), password: DEMO_PASSWORD } });
    const body = res.json<{ accessToken: string; user: { id: string } }>();
    return { id: body.user.id, auth: `Bearer ${body.accessToken}` };
  }

  const draft = (userId: string, key: string, over: Partial<AlertDraft> = {}): AlertDraft => ({
    userId,
    companyId,
    caFirmId: null,
    kind: 'gst_due',
    entityId: null,
    params: { returnType: 'gstr1', dueOn: '2026-12-11' },
    link: { to: 'gst', companyId },
    dedupeKey: `test:${run}:${key}`,
    ...over,
  });
  const stored = (key: string) =>
    platform(async (c) => (await c.query<{ id: string; email_status: string }>('SELECT id, email_status FROM notifications WHERE dedupe_key = $1', [`test:${run}:${key}`])).rows);

  beforeAll(async () => {
    const { buildApp } = await import('../../src/app.js');
    ({ pool } = await import('../../src/db/client.js'));
    service = await import('../../src/modules/notifications/notifications.service.js');
    tenancy = await import('../../src/modules/tenancy/tenancy.service.js');
    app = await buildApp();
    await app.ready();
    owner = await signIn('business-owner');
    sales = await signIn('sales-user');
    const companies = await platform(async (c) => (await c.query<{ id: string; name: string }>("SELECT id, name FROM companies WHERE name IN ('Demo Company A', 'Demo Company D')")).rows);
    companyId = companies.find((c) => c.name.endsWith('A'))!.id;
    foreignCompanyId = companies.find((c) => c.name.endsWith('D'))!.id;
  });

  afterAll(async () => {
    await platform((c) => c.query('DELETE FROM notifications WHERE dedupe_key LIKE $1', [`test:${run}:%`]));
    await platform((c) => c.query("DELETE FROM notification_preferences WHERE user_id = $1 AND topic = 'due'", [sales.id]));
    await app.close();
  });

  it('stores an alert once, however often the job runs', async () => {
    expect(await platform((c) => service.store(c, [draft(owner.id, 'once')]))).toBe(1);
    expect(await platform((c) => service.store(c, [draft(owner.id, 'once')]))).toBe(0);
  });

  it('is visible to its owner only', async () => {
    await platform((c) => service.store(c, [draft(owner.id, 'mine')]));
    const [row] = await stored('mine');
    const other = await app.inject({ method: 'POST', url: `/api/v1/notifications/${row!.id}/read`, headers: { authorization: sales.auth } });
    expect(other.statusCode).toBe(404);
    const mine = await app.inject({ method: 'POST', url: `/api/v1/notifications/${row!.id}/read`, headers: { authorization: owner.auth } });
    expect(mine.statusCode).toBe(200);
    expect(mine.json()).toMatchObject({ kind: 'gst_due', link: { to: 'gst', companyId }, company: { name: 'Demo Company A' } });
    expect((await app.inject({ method: 'GET', url: '/api/v1/notifications' })).statusCode).toBe(401);
  });

  it('hides an alert about a company its owner cannot open, and does not email it', async () => {
    await platform((c) => service.store(c, [draft(owner.id, 'foreign', { companyId: foreignCompanyId, link: { to: 'gst', companyId: foreignCompanyId } })]));
    const [row] = await stored('foreign');
    const res = await app.inject({ method: 'POST', url: `/api/v1/notifications/${row!.id}/read`, headers: { authorization: owner.auth } });
    expect(res.statusCode).toBe(404);
    const list = await app.inject({ method: 'GET', url: '/api/v1/notifications?pageSize=100', headers: { authorization: owner.auth } });
    expect(list.json<{ data: { id: string }[] }>().data.map((d) => d.id)).not.toContain(row!.id);
    const sent: unknown[] = [];
    await service.deliverEmail(pool, [row!.id], async (m) => sent.push(m));
    expect(sent).toHaveLength(0);
    expect((await stored('foreign'))[0]!.email_status).toBe('skipped');
  });

  it('puts several alerts in one email, sends it once, and keeps it queued when sending fails', async () => {
    await platform((c) => service.store(c, [draft(owner.id, 'mail-1'), draft(owner.id, 'mail-2')]));
    const ids = [...(await stored('mail-1')), ...(await stored('mail-2'))].map((r) => r.id);
    await expect(service.deliverEmail(pool, ids, () => Promise.reject(new Error('mail down')))).rejects.toThrow('mail down');
    const sent: { to: string; subject: string; text: string }[] = [];
    const send = async (m: { to: string; subject: string; text: string }): Promise<void> => void sent.push(m);
    await service.deliverEmail(pool, ids, send);
    await service.deliverEmail(pool, ids, send);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe(demoEmail('business-owner'));
    for (const id of ids) expect(sent[0]!.text).toContain(`/notifications?open=${id}`);
  });

  it("respects the person's choices", async () => {
    const put = (inApp: boolean, email: boolean) =>
      app.inject({ method: 'PUT', url: '/api/v1/notifications/preferences', headers: { authorization: sales.auth }, payload: { preferences: [{ topic: 'due', inApp, email }] } });
    expect((await put(false, false)).statusCode).toBe(200);
    expect(await platform((c) => service.store(c, [draft(sales.id, 'off')]))).toBe(0);
    expect((await put(false, true)).statusCode).toBe(200);
    expect(await platform((c) => service.store(c, [draft(sales.id, 'email-only')]))).toBe(1);
    const count = await app.inject({ method: 'GET', url: '/api/v1/notifications?pageSize=100', headers: { authorization: sales.auth } });
    const [row] = await stored('email-only');
    expect(row!.email_status).toBe('queued');
    expect(count.json<{ data: { id: string }[] }>().data.map((d) => d.id)).not.toContain(row!.id);
  });
});
