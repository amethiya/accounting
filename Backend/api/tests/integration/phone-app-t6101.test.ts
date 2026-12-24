import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import './helpers/live-env.js';
import { DEMO_PASSWORD, demoEmail } from './helpers/live-env.js';
import type { PushMessage } from '../../src/lib/phone-push.js';
import type * as NotificationsService from '../../src/modules/notifications/notifications.service.js';
import type { AlertDraft } from '../../src/modules/notifications/notifications.types.js';
import type * as TenancyService from '../../src/modules/tenancy/tenancy.service.js';

/** T-6101 to T-6103 against the real database: phone and computer together, alerts on the phone, a report as rows. */
process.env['PUSH_SERVICE'] = 'expo';

interface Session {
  id: string;
  auth: string;
  refreshToken: string;
}

describe('the phone app', () => {
  let app: FastifyInstance;
  let pool: Pool;
  let service: typeof NotificationsService;
  let tenancy: typeof TenancyService;
  let companyId: string;
  const run = randomUUID();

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

  async function signIn(slug: string, client?: 'phone'): Promise<Session> {
    const headers = client ? { 'x-session-client': client } : {};
    const res = await app.inject({ method: 'POST', url: '/api/v1/auth/login', headers, payload: { email: demoEmail(slug), password: DEMO_PASSWORD } });
    const body = res.json<{ accessToken: string; refreshToken: string; user: { id: string } }>();
    return { id: body.user.id, auth: `Bearer ${body.accessToken}`, refreshToken: body.refreshToken };
  }
  const isIn = async (s: Session) => (await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { authorization: s.auth } })).statusCode === 200;
  const phone = (n: string, locale: 'en' | 'hi' = 'en') => ({ token: `ExponentPushToken[${run}-${n}]`, platform: 'android', locale });
  const register = (s: Session, payload: object) => app.inject({ method: 'PUT', url: '/api/v1/notifications/phone', headers: { authorization: s.auth }, payload });

  const alert = (userId: string, key: string): AlertDraft => ({
    userId,
    companyId,
    caFirmId: null,
    kind: 'gst_due',
    entityId: null,
    params: { returnType: 'gstr1', dueOn: '2026-12-11' },
    link: { to: 'gst', companyId },
    dedupeKey: `phone:${run}:${key}`,
  });
  const store = (...drafts: AlertDraft[]) => platform((c) => service.store(c, drafts));
  const statusOf = (key: string) =>
    platform(async (c) => (await c.query<{ push_status: string }>('SELECT push_status FROM notifications WHERE dedupe_key = $1', [`phone:${run}:${key}`])).rows[0]!.push_status);
  async function deliver(gone: string[] = []): Promise<PushMessage[]> {
    const sent: PushMessage[] = [];
    await service.deliverPushes(pool, async (messages) => {
      sent.push(...messages);
      return { gone };
    });
    return sent;
  }

  beforeAll(async () => {
    const { buildApp } = await import('../../src/app.js');
    ({ pool } = await import('../../src/db/client.js'));
    service = await import('../../src/modules/notifications/notifications.service.js');
    tenancy = await import('../../src/modules/tenancy/tenancy.service.js');
    app = await buildApp();
    await app.ready();
    companyId = await platform(async (c) => (await c.query<{ id: string }>("SELECT id FROM companies WHERE name = 'Demo Company A'")).rows[0]!.id);
  });

  afterAll(async () => {
    await platform((c) => c.query('DELETE FROM notifications WHERE dedupe_key LIKE $1', [`phone:${run}:%`]));
    await platform((c) => c.query('DELETE FROM phone_devices WHERE token LIKE $1', [`%${run}%`]));
    await app.close();
  });

  it('keeps one phone and one computer signed in together, and replaces only the same kind', async () => {
    const web = await signIn('business-owner');
    const mobile = await signIn('business-owner', 'phone');
    expect(await isIn(web)).toBe(true);
    expect(await isIn(mobile)).toBe(true);

    const secondPhone = await signIn('business-owner', 'phone');
    expect([await isIn(web), await isIn(mobile), await isIn(secondPhone)]).toEqual([true, false, true]);
    const refused = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh', headers: { 'x-session-client': 'phone' }, payload: { refreshToken: mobile.refreshToken } });
    expect(refused.json<{ error: { reason: string } }>().error.reason).toBe('SESSION_SUPERSEDED');

    const secondWeb = await signIn('business-owner');
    expect([await isIn(web), await isIn(secondPhone), await isIn(secondWeb)]).toEqual([false, true, true]);
  });

  it('sends an alert to the signed-in phone once, in the language of the phone', async () => {
    const mobile = await signIn('business-owner', 'phone');
    expect((await register(mobile, { ...phone('a'), token: 'not-a-token' })).statusCode).toBe(400);
    expect((await register(mobile, phone('a', 'hi'))).statusCode).toBe(204);
    await store(alert(mobile.id, 'one'));
    const sent = await deliver();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: phone('a').token, title: 'Demo Company A' });
    expect(sent[0]!.body).toMatch(/GSTR-1.*[\u0900-\u097F]/);
    expect(sent[0]!.data.alertId).toMatch(/^[0-9a-f-]{36}$/);
    expect(await deliver()).toHaveLength(0);
    expect(await statusOf('one')).toBe('sent');
  });

  it('keeps an alert waiting when the push service is down, and makes one line of many', async () => {
    const mobile = await signIn('business-owner', 'phone');
    await register(mobile, phone('b'));
    await store(...['1', '2', '3', '4'].map((n) => alert(mobile.id, `many-${n}`)));
    await expect(service.deliverPushes(pool, () => Promise.reject(new Error('down')))).rejects.toThrow('down');
    expect(await statusOf('many-1')).toBe('queued');
    const sent = await deliver();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.data.alertId).toBeNull();
    expect(sent[0]!.body).toContain('4');
  });

  it('sends nothing to a phone that signed out, changed hands or lost the app', async () => {
    const first = await signIn('business-owner', 'phone');
    await register(first, phone('c'));
    // The same phone, now with somebody else's account.
    const other = await signIn('sales-user', 'phone');
    expect((await register(other, phone('c'))).statusCode).toBe(204);
    await store(alert(first.id, 'moved'));
    expect((await deliver()).filter((m) => m.to === phone('c').token)).toHaveLength(0);
    expect(await statusOf('moved')).not.toBe('sent');

    await store(alert(other.id, 'gone'));
    expect(await deliver([phone('c').token])).toHaveLength(1);
    await store(alert(other.id, 'after-gone'));
    expect(await statusOf('after-gone')).toBe('none');

    await register(other, phone('d'));
    await store(alert(other.id, 'late'));
    await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers: { authorization: other.auth } });
    expect(await deliver()).toHaveLength(0);
    expect(await statusOf('late')).toBe('skipped');
  });

  it('hands the messages to the push service in its own form, and reads back which phones are gone', async () => {
    const { sendPushes } = await import('../../src/lib/phone-push.js');
    const fetched = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ data: [{ status: 'ok', id: '1' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }] }), { status: 200 }),
    );
    const message = (n: string): PushMessage => ({ to: phone(n).token, title: 'T', body: 'B', data: { alertId: null } });
    expect(await sendPushes([message('x'), message('y')])).toEqual({ gone: [phone('y').token] });
    expect(JSON.parse(fetched.mock.calls[0]![1]!.body as string)).toMatchObject([{ to: phone('x').token, channelId: 'alerts' }, { to: phone('y').token }]);
    fetched.mockResolvedValueOnce(new Response('no', { status: 503 }));
    await expect(sendPushes([message('x')])).rejects.toThrow('503');
    fetched.mockRestore();
  });

  it('gives a report as worded rows, only to those who may see it', async () => {
    const body = { params: { dateFrom: '2025-04-01', dateTo: '2026-03-31' } };
    const read = async (s: Session, path: string, payload: object) =>
      app.inject({ method: 'POST', url: `/api/v1/reports/${path}/table`, headers: { authorization: s.auth, 'x-company-id': companyId, 'accept-language': 'en' }, payload });
    const owner = await signIn('business-owner', 'phone');
    const profit = await read(owner, 'profit_and_loss', body);
    expect(profit.statusCode).toBe(200);
    const view = profit.json<{ title: string; columns: unknown[]; rows: { cells: Record<string, string> }[]; cut: boolean }>();
    expect(view.title).toMatch(/profit/i);
    expect(view.rows.length).toBeGreaterThan(0);
    expect(view.cut).toBe(false);
    expect((await read(owner, 'stock_summary', { params: {} })).statusCode).toBe(404);
    expect((await read(owner, 'stock/stock_summary', { params: {} })).statusCode).toBe(200);
    const sales = await signIn('sales-user', 'phone');
    expect((await read(sales, 'profit_and_loss', body)).statusCode).toBe(403);
  });
});
