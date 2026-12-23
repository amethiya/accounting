import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { demoEmail, DEMO_PASSWORD } from './helpers/live-env.js';
import { readyTestApp } from './helpers/test-app.js';
import type * as SessionRegistry from '../../src/lib/session-events.js';
import type * as AuthService from '../../src/modules/auth/auth.service.js';

/** The refresh token of a browser portal lives in an httpOnly cookie; every other client keeps getting it in the answer. */

const EMAIL = demoEmail('auditor');
const PORTAL = 'http://localhost:5173';

let app: FastifyInstance;
let auth: typeof AuthService;
let registry: typeof SessionRegistry;

beforeAll(async () => {
  const { buildApp } = await import('../../src/app.js');
  auth = await import('../../src/modules/auth/auth.service.js');
  registry = await import('../../src/lib/session-events.js');
  app = buildApp();
  await readyTestApp(app);
}, 30_000);

afterAll(async () => {
  await app.close();
});

const post = (path: string) => request(app.server).post(`/api/v1${path}`);
const setCookie = (res: request.Response): string => ([] as string[]).concat(res.headers['set-cookie'] ?? []).join('\n');
const cookieOf = (res: request.Response): string => setCookie(res).split(';')[0] ?? '';

async function portalLogin(client: 'web' | 'admin' = 'web') {
  const res = await post('/auth/login').set('X-Session-Client', client).send({ email: EMAIL, password: DEMO_PASSWORD });
  expect(res.status).toBe(200);
  const body = res.body as { accessToken: string; user: { id: string } };
  return { res, cookie: cookieOf(res), accessToken: body.accessToken, userId: body.user.id };
}

describe('a browser portal', () => {
  it('gets the refresh token only in a cookie that scripts cannot read', async () => {
    const { res } = await portalLogin();
    expect(res.body).not.toHaveProperty('refreshToken');
    expect(setCookie(res)).toMatch(/^vitta_refresh_web=/);
    expect(setCookie(res)).toContain('HttpOnly');
    expect(setCookie(res)).toContain('SameSite=Strict');
    expect(setCookie(res)).toContain('Path=/api/v1/auth');
  });

  it('refreshes with the cookie, which changes each time', async () => {
    const { cookie, userId } = await portalLogin();
    const res = await post('/auth/refresh').set('X-Session-Client', 'web').set('Cookie', cookie).send({ userId });
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('accessToken');
    expect(res.body).not.toHaveProperty('refreshToken');
    expect(cookieOf(res)).toMatch(/^vitta_refresh_web=.+/);
    expect(cookieOf(res)).not.toBe(cookie);
  });

  it('is refused without a cookie, with the other portal’s cookie, and with the token in the body', async () => {
    const { cookie, userId } = await portalLogin('web');
    const refused = await Promise.all([
      post('/auth/refresh').set('X-Session-Client', 'web').send({ userId }),
      post('/auth/refresh').set('X-Session-Client', 'admin').set('Cookie', cookie).send({ userId }),
      post('/auth/refresh').set('X-Session-Client', 'web').send({ userId, refreshToken: cookie.split('=')[1] }),
    ]);
    expect(refused.map((r) => r.status)).toEqual([401, 401, 401]);
  });

  it('is refused when the cookie belongs to somebody else, and that session stays usable', async () => {
    const { cookie, userId } = await portalLogin();
    const refresh = (id: string) => post('/auth/refresh').set('X-Session-Client', 'web').set('Cookie', cookie).send({ userId: id });
    expect((await refresh(randomUUID())).status).toBe(401);
    expect((await refresh(userId)).status).toBe(200);
  });

  it('loses the cookie on logout', async () => {
    const { cookie, accessToken, userId } = await portalLogin();
    const out = await post('/auth/logout').set('X-Session-Client', 'web').set('Authorization', `Bearer ${accessToken}`);
    expect(out.status).toBe(204);
    expect(cookieOf(out)).toBe('vitta_refresh_web=');
    expect((await post('/auth/refresh').set('X-Session-Client', 'web').set('Cookie', cookie).send({ userId })).status).toBe(401);
  });
});

describe('any other client, such as the phone app', () => {
  it('gets the refresh token in the answer and sends it in the body, with no cookie', async () => {
    const login = await post('/auth/login').send({ email: EMAIL, password: DEMO_PASSWORD });
    const { refreshToken } = login.body as { refreshToken: string };
    expect(refreshToken).toBeTruthy();
    expect(setCookie(login)).toBe('');
    const res = await post('/auth/refresh').send({ refreshToken });
    expect(res.status).toBe(200);
    expect((res.body as { refreshToken: string }).refreshToken).not.toBe(refreshToken);
    expect((await post('/auth/refresh').send({})).status).toBe(401);
  });
});

describe('which pages may use the cookie', () => {
  const allowed = async (origin: string) =>
    (await request(app.server).get('/api/v1/health').set('Origin', origin)).headers['access-control-allow-credentials'] === 'true';

  it('our portals may, a stranger’s page may not', async () => {
    expect(await allowed(PORTAL)).toBe(true);
    expect(await allowed('http://some-partner.localhost:5175')).toBe(true);
    expect(await allowed('https://evil.example')).toBe(false);
    expect(await allowed('https://localhost.evil.example')).toBe(false);
    expect(await allowed('null')).toBe(false);
  });
});

describe('a session that another sign-in replaced', () => {
  const meta = { userAgent: null, ipAddress: null };

  it('is not brought back by a refresh that was already under way', async () => {
    const sid = randomUUID();
    const entry = { userId: randomUUID(), email: 'a@b.test', issuedAt: new Date().toISOString(), deviceLabel: null };
    await registry.registerSession(sid, entry);
    expect(await registry.renewSession(sid, entry)).toBe(true);
    await registry.deleteSession(sid);
    expect(await registry.renewSession(sid, entry)).toBe(false);
    expect(await registry.getSessionEntry(sid)).toBeNull();
  });

  it('is not brought back when the replaced sign-in finishes last', async () => {
    const { userId } = await portalLogin();
    const user = { id: userId, email: EMAIL, fullName: 'Demo', mfaEnabled: false };
    const first = await auth.startSession(user, meta);
    const second = await (await auth.startSession(user, meta)).finish();
    const late = await first.finish();
    expect(await registry.getSessionEntry(late.accessTokenPayload.sid)).toBeNull();
    expect(await registry.getSessionEntry(second.accessTokenPayload.sid)).not.toBeNull();
  });
});
