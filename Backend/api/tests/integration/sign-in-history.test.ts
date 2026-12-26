import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { demoEmail } from './helpers/live-env.js';
import { startHarness } from './helpers/specialist.js';
import type { Harness } from './helpers/specialist.js';

/** T-6507: an owner sees when their people signed in and which tries failed, and nobody else's. */
let h: Harness;
beforeAll(async () => {
  h = await startHarness();
}, 60_000);
afterAll(async () => h.close());

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

describe('sign-in history', () => {
  it('lists sign-ins with the device, how they ended, and failed tries', async () => {
    const owner = await h.as('business-owner');
    const company = (await owner.get('/companies')).body.data[0].id as string;
    await request(h.app.server).post('/api/v1/auth/login').set('User-Agent', CHROME).send({ email: demoEmail('accountant-manager'), password: 'not-the-password' });
    await h.as('accountant-manager');
    await h.as('accountant-manager');

    const { status, body } = await owner.get(`/companies/${company}/sign-ins?pageSize=100`);
    if (status !== 200) throw new Error(JSON.stringify(body));
    expect(status).toBe(200);
    const accountant = body.data.filter((r: { user: { login: string } }) => r.user.login === demoEmail('accountant-manager'));
    expect(accountant[0]).toMatchObject({ result: 'signed_in', endedAt: null, end: null });
    expect(accountant[1]).toMatchObject({ result: 'signed_in', end: 'superseded' });
    expect(accountant[2]).toMatchObject({ result: 'failed', failure: 'bad_password', device: 'Chrome on Windows' });
    expect(JSON.stringify(body)).not.toMatch(/token|hash/i);

    const failed = (await owner.get(`/companies/${company}/sign-ins?result=failed&userId=${accountant[0].user.id}`)).body;
    expect(failed).toMatchObject({ total: 1, data: [{ failure: 'bad_password' }] });
    expect((await owner.get(`/companies/${company}/sign-ins?dateTo=2020-01-01`)).body.total).toBe(0);
  });

  it('shows only the people of this company, to those who manage people', async () => {
    const owner = await h.as('business-owner');
    const company = (await owner.get('/companies')).body.data[0].id as string;
    const all = await owner.get(`/companies/${company}/sign-ins?pageSize=100`);
    if (all.status !== 200) throw new Error(JSON.stringify(all.body));
    const logins = new Set((await owner.get(`/companies/${company}/sign-ins?pageSize=100`)).body.data.map((r: { user: { login: string } }) => r.user.login));
    const members = (await owner.get(`/companies/${company}/members?status=all&pageSize=100`)).body.data.map((m: { email: string }) => m.email);
    expect([...logins].every((l) => members.includes(l))).toBe(true);
    const other = await h.company([]);
    expect((await owner.get(`/companies/${other.id}/sign-ins`)).status).toBeGreaterThanOrEqual(403);
    expect((await other.get(`/companies/${other.id}/sign-ins`)).body.total).toBe(0);
  });

  it('starts when the person joined', async () => {
    const c = await h.company([]);
    const [user] = await c.sql<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [demoEmail('accountant-manager')]);
    const [role] = await c.sql<{ id: string }>(`SELECT id FROM roles WHERE slug = 'accountant-manager' LIMIT 1`);
    await c.sql(`INSERT INTO user_role_assignments (user_id, role_id, scope_type, scope_id) VALUES ($1, $2, 'company', $3)`, [user!.id, role!.id, c.id]);
    expect((await c.get(`/companies/${c.id}/sign-ins`)).body.total).toBe(0);
    await request(h.app.server).post('/api/v1/auth/login').send({ email: demoEmail('accountant-manager'), password: 'wrong' });
    expect((await c.get(`/companies/${c.id}/sign-ins`)).body).toMatchObject({ total: 1, data: [{ failure: 'bad_password' }] });
    // Other files expect this demo person in one company only.
    await c.sql(`DELETE FROM user_role_assignments WHERE user_id = $1 AND scope_id = $2`, [user!.id, c.id]);
  });
});
