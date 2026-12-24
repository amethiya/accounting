import type { FastifyInstance } from 'fastify';
import { authenticator } from 'otplib';
import { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import './helpers/live-env.js';
import { createBareUser, FIXTURE_PASSWORD } from './helpers/t0209-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';
import type { MailJobMessage } from '../../src/jobs/queues.js';

/** Signing in, changing a password and setting a forgotten one, against the real database and Redis. */
const NEW_PASSWORD = 'Another@12345';

let app: FastifyInstance;
let db: Client;
let sendPasswordReset: (email: string, send: (message: MailJobMessage) => Promise<unknown>) => Promise<void>;

const reasonOf = (res: request.Response) => (res.body as { error?: { reason?: string } }).error?.reason;
const login = (email: string, password: string, mfaCode?: string) => request(app.server).post('/api/v1/auth/login').send({ email, password, ...(mfaCode ? { mfaCode } : {}) });
const post = (path: string, body: object, token?: string) => {
  const req = request(app.server).post(`/api/v1/auth${path}`);
  if (token) void req.set('Authorization', `Bearer ${token}`);
  return req.send(body);
};
const tokenOf = async (email: string, password = FIXTURE_PASSWORD): Promise<string> => {
  const res = await login(email, password);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return (res.body as { accessToken: string }).accessToken;
};
/** Does what the mail worker does and gives the link's token, or null when no email goes out. */
async function resetTokenFor(email: string): Promise<string | null> {
  const mails: MailJobMessage[] = [];
  await sendPasswordReset(email, async (message) => mails.push(message));
  return mails.length === 0 ? null : decodeURIComponent(/#token=([\w%-]+)/.exec(mails[0]!.text)![1]!);
}

beforeAll(async () => {
  process.env['RATE_LIMIT_MAX'] = '100000';
  db = new Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await db.connect();
  const { buildApp } = await import('../../src/app.js');
  app = await readyTestApp(buildApp());
  ({ sendPasswordReset } = await import('../../src/modules/auth/auth.password-reset.js'));
}, 60_000);

afterAll(async () => {
  await app.close();
  await db.end();
});

describe('the sign-in lock', () => {
  it('counts guesses sent at the same moment, and then refuses the right password too', async () => {
    const { email } = await createBareUser(db, 'lock');
    const guesses = await Promise.all(Array.from({ length: 9 }, () => login(email, 'Wrong@123456')));
    const reasons = guesses.map(reasonOf);
    expect(reasons.filter((r) => r === 'AUTH_INVALID_CREDENTIALS').length).toBeLessThanOrEqual(5);
    expect(reasonOf(await login(email, FIXTURE_PASSWORD))).toBe('AUTH_ACCOUNT_LOCKED');
  });

  it('answers the same for an email without an account', async () => {
    const email = `nobody-${Date.now()}@test.local`;
    const reasons: Array<string | undefined> = [];
    for (let i = 0; i < 7; i += 1) reasons.push(reasonOf(await login(email, 'Wrong@123456')));
    expect(reasons[0]).toBe('AUTH_INVALID_CREDENTIALS');
    expect(reasons.at(-1)).toBe('AUTH_ACCOUNT_LOCKED');
  });
});

describe('changing the password', () => {
  it('needs the current one, refuses the same one, and then only the new one signs in', async () => {
    const { email } = await createBareUser(db, 'change');
    const token = await tokenOf(email);
    expect(reasonOf(await post('/change-password', { currentPassword: 'Wrong@123456', newPassword: NEW_PASSWORD }, token))).toBe('AUTH_PASSWORD_INCORRECT');
    expect(reasonOf(await post('/change-password', { currentPassword: FIXTURE_PASSWORD, newPassword: FIXTURE_PASSWORD }, token))).toBe('AUTH_PASSWORD_SAME');
    expect((await post('/change-password', { currentPassword: FIXTURE_PASSWORD, newPassword: NEW_PASSWORD }, token)).status).toBeLessThan(300);
    expect(reasonOf(await login(email, FIXTURE_PASSWORD))).toBe('AUTH_INVALID_CREDENTIALS');
    await tokenOf(email, NEW_PASSWORD);
  });
});

describe('a forgotten password', () => {
  it('says the same whether or not the email has an account, and mails only the one that has', async () => {
    const { email } = await createBareUser(db, 'forgot');
    expect((await post('/forgot-password', { email })).status).toBe(204);
    expect((await post('/forgot-password', { email: 'nobody-here@test.local' })).status).toBe(204);
    expect(await resetTokenFor('nobody-here@test.local')).toBeNull();
  });

  it('sets a new password once, from the newest link only', async () => {
    const { email } = await createBareUser(db, 'reset');
    const older = await resetTokenFor(email);
    const token = await resetTokenFor(email);
    expect(reasonOf(await post('/reset-password', { token: older, newPassword: NEW_PASSWORD }))).toBe('AUTH_RESET_LINK_INVALID');
    expect((await post('/reset-password', { token, newPassword: NEW_PASSWORD })).status).toBe(204);
    expect(reasonOf(await post('/reset-password', { token, newPassword: FIXTURE_PASSWORD }))).toBe('AUTH_RESET_LINK_INVALID');
    await tokenOf(email, NEW_PASSWORD);
  });

  it('stops after five emails in an hour', async () => {
    const { email } = await createBareUser(db, 'many');
    const tokens: Array<string | null> = [];
    for (let i = 0; i < 6; i += 1) tokens.push(await resetTokenFor(email));
    expect(tokens.map((t) => t !== null)).toEqual([true, true, true, true, true, false]);
  });
});

describe('two-step sign-in', () => {
  it('needs the password to turn on, cannot be replaced while on, and takes each recovery code once', async () => {
    const { email } = await createBareUser(db, 'mfa');
    const token = await tokenOf(email);
    expect(reasonOf(await post('/mfa/enroll', { password: 'Wrong@123456' }, token))).toBe('AUTH_PASSWORD_INCORRECT');
    const { secret } = (await post('/mfa/enroll', { password: FIXTURE_PASSWORD }, token)).body as { secret: string };
    const { recoveryCodes } = (await post('/mfa/verify', { code: authenticator.generate(secret) }, token)).body as { recoveryCodes: string[] };
    expect(reasonOf(await post('/mfa/enroll', { password: FIXTURE_PASSWORD }, token))).toBe('AUTH_MFA_ALREADY_ENABLED');
    // The next step, not a failure: a client that gets an error here cannot show the field for the code.
    const asked = await login(email, FIXTURE_PASSWORD);
    expect([asked.status, asked.body]).toEqual([200, { mfaRequired: true }]);
    expect(reasonOf(await login(email, FIXTURE_PASSWORD, '000000'))).toBe('AUTH_MFA_CODE_INVALID');
    expect((await login(email, FIXTURE_PASSWORD, recoveryCodes[0])).status).toBe(200);
    expect((await login(email, FIXTURE_PASSWORD, recoveryCodes[0])).status).toBe(401);
  });
});
