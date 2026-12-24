import type {
  BulkCustomerLoginResponse,
  CustomerLoginList,
  CustomerLoginSecret,
  PortalSummaryView,
  PortalUploadListResponse,
  PortalUploadResponse,
  PracticeCustomerListResponse,
  PracticeUploadListResponse,
} from '@books/shared';
import type { FastifyInstance } from 'fastify';
import { randomBytes, randomUUID } from 'node:crypto';
import { readdirSync, rmSync } from 'node:fs';
import { Pool, type Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { TEST_STORAGE } from './helpers/files-env.js';
import { createForeignFixtures, createScopedUser, FIXTURE_PASSWORD } from './helpers/t0209-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';

/**
 * The customer portal end to end against a real database: an accountant gives a customer a login, the customer picks a
 * password, sends papers, and the accountant works through them. The suite builds its own two firms:
 *   "Alpha" and "Beta" are the firm's customers ("staff" works on Alpha only), "Foreign" belongs to the other firm.
 */
type Who = 'owner' | 'manager' | 'staff' | 'intern' | 'otherOwner' | 'alphaOwner' | 'customer' | 'betaCustomer';
type Key = 'alpha' | 'beta' | 'foreign' | 'spare';

const PERIOD = '2026-11';
const pdf = (): Buffer => Buffer.concat([Buffer.from('%PDF-1.4\n'), randomBytes(300)]);
const png = (): Buffer => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), randomBytes(300)]);
const mobile = (): string => `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;

let app: FastifyInstance;
let db: Client;
let firmId: string;
let otherFirmId: string;
const tokens = {} as Record<Who, string>;
const ids = {} as Record<Who, string>;
const company = {} as Record<Key, string>;
let customerLogin: CustomerLoginSecret;
let customerId: string;

const reasonOf = (res: request.Response): string | undefined => (res.body as { error?: { reason?: string } }).error?.reason;
const login = (email: string, password: string, newPassword?: string) => request(app.server).post('/api/v1/auth/login').send({ email, password, ...(newPassword ? { newPassword } : {}) });

type Method = 'get' | 'post' | 'put' | 'delete';
const inCompany = (who: Who, method: Method, path: string, key: Key = 'alpha') =>
  request(app.server)[method](`/api/v1/portal${path}`).set('Authorization', `Bearer ${tokens[who]}`).set('X-Company-Id', company[key]);
const atFirm = (who: Who, method: Method, path: string) =>
  request(app.server)[method](`/api/v1/practice/portal${path}`).set('Authorization', `Bearer ${tokens[who]}`).set('X-Scope', `ca_firm:${who === 'otherOwner' ? otherFirmId : firmId}`);

function send(who: Who, kind: string, files: [string, Buffer][], key: Key = 'alpha', period = PERIOD) {
  let req = inCompany(who, 'post', '/uploads', key).field('kind', kind).field('period', period);
  for (const [filename, bytes] of files) req = req.attach('file', bytes, { filename, contentType: filename.endsWith('.png') ? 'image/png' : filename.endsWith('.csv') ? 'text/csv' : 'application/pdf' });
  return req;
}
async function sent(who: Who, kind: string, name: string, key: Key = 'alpha', bytes = pdf()): Promise<string> {
  const res = await send(who, kind, [[name, bytes]], key);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return (res.body as PortalUploadResponse).files[0]!.id;
}
const binary = (r: request.Test) =>
  r.buffer(true).parse((res, done) => {
    const parts: Buffer[] = [];
    res.on('data', (c: Buffer) => parts.push(c)).on('end', () => done(null, Buffer.concat(parts)));
  });
const onDisk = (): number => readdirSync(TEST_STORAGE, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).length;

async function newCustomer(companyId: string, body: Record<string, unknown> = {}, who: Who = 'owner') {
  return atFirm(who, 'post', `/customers/${companyId}/logins`).send({ fullName: 'Ravi Shah', loginId: mobile(), ...body });
}

beforeAll(async () => {
  const pg = (await import('pg')).default;
  db = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await db.connect();
  const own = await createForeignFixtures(db, 'portal');
  const other = await createForeignFixtures(db, 'portal-other');
  firmId = own.foreignCaFirmId;
  otherFirmId = other.foreignCaFirmId;

  const emails: Partial<Record<Who, string>> = {};
  const person = async (who: Who, roleSlug: string, scopeType: 'ca_firm' | 'company', scopeId: string) => {
    const u = await createScopedUser(db, { tag: `portal-${who}`, roleSlug, scopeType, scopeId });
    ids[who] = u.userId;
    emails[who] = u.email;
  };
  await person('owner', 'ca-owner', 'ca_firm', firmId);
  await person('manager', 'ca-manager', 'ca_firm', firmId);
  await person('staff', 'ca-staff', 'ca_firm', firmId);
  await person('intern', 'article-intern', 'ca_firm', firmId);
  await person('otherOwner', 'ca-owner', 'ca_firm', otherFirmId);

  const engage = async (key: Key, name: string, firm: { id: string; partnerId: string }): Promise<string> => {
    const made = await db.query<{ id: string }>(`INSERT INTO companies (name, partner_id, ca_firm_id, state_code) VALUES ($1, $2, $3, '27') RETURNING id`, [name, firm.partnerId, firm.id]);
    company[key] = made.rows[0]!.id;
    const e = await db.query<{ id: string }>(`INSERT INTO ca_firm_clients (ca_firm_id, company_id, partner_id) VALUES ($1, $2, $3) RETURNING id`, [firm.id, company[key], firm.partnerId]);
    return e.rows[0]!.id;
  };
  const mine = { id: firmId, partnerId: own.foreignPartnerId };
  const alpha = await engage('alpha', 'Alpha Traders', mine);
  await engage('beta', 'Beta / Stores', mine);
  const spare = await engage('spare', 'Spare Co', mine);
  await db.query(`INSERT INTO ca_firm_client_staff (engagement_id, ca_firm_id, company_id, user_id) VALUES ($1, $2, $3, $4)`, [spare, firmId, company.spare, ids.manager]);
  await engage('foreign', 'Foreign Client', { id: otherFirmId, partnerId: other.foreignPartnerId });
  for (const who of ['staff', 'intern'] as const) {
    await db.query(`INSERT INTO ca_firm_client_staff (engagement_id, ca_firm_id, company_id, user_id) VALUES ($1, $2, $3, $4)`, [alpha, firmId, company.alpha, ids[who]]);
  }
  await person('alphaOwner', 'business-owner', 'company', company.alpha);

  const { buildApp } = await import('../../src/app.js');
  app = buildApp();
  await readyTestApp(app);
  for (const [who, email] of Object.entries(emails) as [Who, string][]) {
    const res = await login(email, FIXTURE_PASSWORD);
    if (res.status !== 200) throw new Error(`login as ${who} failed: ${res.status}`);
    tokens[who] = (res.body as { accessToken: string }).accessToken;
  }
}, 60_000);

afterAll(async () => {
  await app.close();
  await db.end();
  rmSync(TEST_STORAGE, { recursive: true, force: true });
});

describe('giving a customer a login', () => {
  const phone = mobile();

  it('makes a login from a mobile number and shows the starting password once', async () => {
    const res = await newCustomer(company.alpha, { loginId: `+91 ${phone.slice(0, 5)} ${phone.slice(5)}` });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    customerLogin = res.body as CustomerLoginSecret;
    expect(customerLogin.password).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
    expect(customerLogin.login).toMatchObject({ loginId: phone, access: 'simple', state: 'waiting', canReset: true, canTurnOff: true });
    expect(res.headers['cache-control']).toContain('no-store');

    const list = (await atFirm('owner', 'get', `/customers/${company.alpha}/logins`)).body as CustomerLoginList;
    expect(list.logins.map((l) => l.loginId)).toEqual([phone]);
    expect(JSON.stringify(list)).not.toContain(customerLogin.password);
    const log = await db.query<{ t: string }>(`SELECT coalesce(string_agg(to_jsonb(a)::text, ''), '') AS t FROM audit_log a WHERE company_id = $1`, [company.alpha]);
    expect(log.rows[0]!.t).toContain('portal.login_created');
    expect(log.rows[0]!.t).not.toContain(customerLogin.password);
  });

  it('opens nothing until the customer picks their own password', async () => {
    const first = await login(phone, customerLogin.password!);
    expect([first.status, reasonOf(first)]).toEqual([403, 'AUTH_PASSWORD_CHANGE_REQUIRED']);
    expect(first.body).not.toHaveProperty('accessToken');
    expect(reasonOf(await login(phone, customerLogin.password!, customerLogin.password!))).toBe('AUTH_PASSWORD_SAME');
    expect((await login(phone, customerLogin.password!, 'short')).status).toBe(400);
    for (const guessable of [phone, `+91 ${phone}`]) expect(reasonOf(await login(phone, customerLogin.password!, guessable))).toBe('AUTH_PASSWORD_IS_LOGIN');
    expect(reasonOf(await login(phone, 'wrong-password', 'my-own-password-1'))).toBe('AUTH_INVALID_CREDENTIALS');

    const res = await login(phone, customerLogin.password!, 'my-own-password-1');
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    tokens.customer = (res.body as { accessToken: string }).accessToken;
    customerId = (res.body as { user: { id: string } }).user.id;
    expect(res.body.defaultScope).toEqual({ scopeType: 'company', scopeId: company.alpha });
    expect(res.body.permissions).toContain('portal.create');
    expect(res.body.permissions).not.toContain('accounting.create');
    expect(reasonOf(await login(phone, customerLogin.password!))).toBe('AUTH_INVALID_CREDENTIALS');
    // Signing in again supersedes the session above, as everywhere in the app.
    const again = await login(`0${phone}`, 'my-own-password-1');
    tokens.customer = (again.body as { accessToken: string }).accessToken;
  });

  it('refuses a starting password that ran out', async () => {
    const made = (await newCustomer(company.beta)).body as CustomerLoginSecret;
    await db.query(`UPDATE users SET password_expires_at = now() - interval '1 minute' WHERE id = (SELECT user_id FROM portal_logins WHERE id = $1)`, [made.login.id]);
    expect(reasonOf(await login(made.login.loginId, made.password!, 'my-own-password-1'))).toBe('AUTH_PASSWORD_EXPIRED');
    const list = (await atFirm('owner', 'get', `/customers/${company.beta}/logins`)).body as CustomerLoginList;
    expect(list.logins.find((l) => l.id === made.login.id)!.state).toBe('expired');
  });

  it("never touches somebody else's account", async () => {
    const { rows } = await db.query<{ email: string }>('SELECT email FROM users WHERE id = $1', [ids.otherOwner]);
    const res = await newCustomer(company.alpha, { loginId: rows[0]!.email });
    expect([res.status, reasonOf(res)]).toEqual([409, 'PORTAL_LOGIN_TAKEN']);
    expect(reasonOf(await newCustomer(company.alpha, { loginId: phone }))).toBe('PORTAL_LOGIN_EXISTS');
    // The other firm cannot attach this firm's customer to its own client either.
    expect(reasonOf(await newCustomer(company.foreign, { loginId: phone }, 'otherOwner'))).toBe('PORTAL_LOGIN_TAKEN');
  });

  it('lets one person use one login for two customers of the firm, keeping their password', async () => {
    const res = await newCustomer(company.beta, { loginId: phone });
    expect([res.status, (res.body as CustomerLoginSecret).password]).toEqual([201, null]);
    expect((await inCompany('customer', 'get', '/summary', 'beta')).status).toBe(200);
    const off = await atFirm('owner', 'post', `/logins/${(res.body as CustomerLoginSecret).login.id}/turn-off`);
    expect(off.body).toMatchObject({ state: 'off' });
    expect((await inCompany('customer', 'get', '/summary', 'beta')).status).toBe(403);
    expect((await inCompany('customer', 'get', '/summary')).status).toBe(200);
  });

  it('refuses a wrong login ID, a customer of another firm, and staff who may not share logins', async () => {
    expect((await newCustomer(company.alpha, { loginId: '12345' })).status).toBe(400);
    expect(reasonOf(await newCustomer(company.foreign))).toBe('PORTAL_CUSTOMER_NOT_FOUND');
    expect(reasonOf(await newCustomer(company.alpha, {}, 'staff'))).toBe('RBAC_PERMISSION_MISSING');
    expect((await atFirm('staff', 'get', `/customers/${company.beta}/logins`)).status).toBe(404);
  });

  it('gives the whole app only where the company has no owner yet, and only from the firm owner', async () => {
    expect(reasonOf(await newCustomer(company.spare, { access: 'full' }, 'manager'))).toBe('RBAC_PERMISSION_MISSING');
    expect(reasonOf(await newCustomer(company.alpha, { access: 'full' }))).toBe('PORTAL_LOGIN_HAS_OWNER');
    const made = (await newCustomer(company.spare, { access: 'full' })).body as CustomerLoginSecret;
    expect(made.login).toMatchObject({ access: 'full', state: 'waiting', canReset: true, canTurnOff: false });
    expect(reasonOf(await newCustomer(company.spare, { access: 'full' }))).toBe('PORTAL_LOGIN_HAS_OWNER');
    expect((await login(made.login.loginId, made.password!, 'my-own-password-1')).status).toBe(200);
    // From here it is the owner's own account.
    for (const action of ['reset-password', 'turn-off']) expect(reasonOf(await atFirm('owner', 'post', `/logins/${made.login.id}/${action}`))).toBe('PORTAL_LOGIN_NOT_YOURS');
  });

  it('a new password signs the person out and must be changed again', async () => {
    const made = (await newCustomer(company.beta, { loginId: `ravi-${randomUUID()}@shop.in` })).body as CustomerLoginSecret;
    const signedIn = await login(made.login.loginId, made.password!, 'my-own-password-1');
    tokens.betaCustomer = (signedIn.body as { accessToken: string }).accessToken;
    expect((await inCompany('betaCustomer', 'get', '/summary', 'beta')).status).toBe(200);
    const reset = await atFirm('owner', 'post', `/logins/${made.login.id}/reset-password`);
    expect(reset.status).toBe(200);
    expect((await inCompany('betaCustomer', 'get', '/summary', 'beta')).status).toBe(401);
    expect(reasonOf(await login(made.login.loginId, 'my-own-password-1'))).toBe('AUTH_INVALID_CREDENTIALS');
    const back = await login(made.login.loginId, (reset.body as CustomerLoginSecret).password!, 'my-own-password-2');
    tokens.betaCustomer = (back.body as { accessToken: string }).accessToken;
    expect((await inCompany('betaCustomer', 'get', '/summary', 'beta')).status).toBe(200);
  });

  it('cannot reset a person who is also used outside the firm', async () => {
    const made = (await newCustomer(company.beta)).body as CustomerLoginSecret;
    await db.query(
      `INSERT INTO user_role_assignments (user_id, role_id, scope_type, scope_id)
       SELECT l.user_id, r.id, 'company', $2 FROM portal_logins l, roles r WHERE l.id = $1 AND r.slug = 'sales-user' AND r.is_system`,
      [made.login.id, company.foreign],
    );
    expect(reasonOf(await atFirm('owner', 'post', `/logins/${made.login.id}/reset-password`))).toBe('PORTAL_LOGIN_NOT_YOURS');
  });

  it('turns a login off and on again, and the company sees it in its own list of people', async () => {
    const made = (await newCustomer(company.beta)).body as CustomerLoginSecret;
    const state = async () =>
      (await db.query<{ status: string }>(`SELECT m.status FROM company_memberships m JOIN portal_logins l ON l.user_id = m.user_id AND l.company_id = m.company_id WHERE l.id = $1`, [made.login.id])).rows[0]!.status;
    expect(await state()).toBe('active');
    expect((await atFirm('owner', 'post', `/logins/${made.login.id}/turn-off`)).body).toMatchObject({ state: 'off', canReset: false });
    expect(await state()).toBe('deactivated');
    expect((await atFirm('owner', 'post', `/logins/${made.login.id}/turn-off`)).status).toBe(200);
    expect((await atFirm('owner', 'post', `/logins/${made.login.id}/turn-on`)).body).toMatchObject({ state: 'waiting' });
    expect(await state()).toBe('active');
    expect((await atFirm('otherOwner', 'post', `/logins/${made.login.id}/turn-off`)).status).toBe(404);
  });

  it('makes many logins at once and reports the rows that failed', async () => {
    const same = mobile();
    const res = await atFirm('owner', 'post', '/logins/bulk').send({
      logins: [
        { companyId: company.alpha, fullName: 'One', loginId: same },
        { companyId: company.foreign, fullName: 'Two', loginId: mobile() },
        { companyId: company.beta, fullName: 'Three', loginId: same },
        { companyId: company.beta, fullName: 'Four', loginId: same },
      ],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const rows = (res.body as BulkCustomerLoginResponse).results;
    expect(rows.map((r) => r.failed)).toEqual([null, 'PORTAL_CUSTOMER_NOT_FOUND', null, 'PORTAL_LOGIN_EXISTS']);
    expect([rows[0]!.password !== null, rows[2]!.password]).toEqual([true, null]);
    expect(rows[0]!.loginId).toBe(same);
  });
});

describe('sending papers', () => {
  it('takes a photo and a PDF, and names a file that was sent before', async () => {
    const bill = pdf();
    const res = await send('customer', 'purchase_bill', [['bill.pdf', bill], ['photo.png', png()]]);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const body = res.body as PortalUploadResponse;
    expect(body.files.map((f) => [f.fileName, f.status, f.period, f.canRemove])).toEqual([['bill.pdf', 'new', PERIOD, true], ['photo.png', 'new', PERIOD, true]]);
    const before = onDisk();
    const again = (await send('customer', 'sales_bill', [['copy.pdf', bill], ['new.pdf', pdf()]])).body as PortalUploadResponse;
    expect([again.duplicates, again.files.map((f) => f.fileName)]).toEqual([['copy.pdf'], ['new.pdf']]);
    expect(onDisk()).toBe(before + 1);
  });

  it.each([
    ['a program named .pdf', 'sales_bill', PERIOD, 'x.pdf', Buffer.from('MZ program'), 415, 'PORTAL_UPLOAD_TYPE_UNSUPPORTED'],
    ['an empty file', 'sales_bill', PERIOD, 'x.pdf', Buffer.alloc(0), 422, 'PORTAL_UPLOAD_EMPTY'],
    ['more than 10 MB', 'sales_bill', PERIOD, 'x.pdf', Buffer.concat([pdf(), Buffer.alloc(10 * 1024 * 1024)]), 413, 'PORTAL_UPLOAD_TOO_LARGE'],
    ['an unknown kind', 'selfie', PERIOD, 'x.pdf', pdf(), 400, 'REQUEST_VALIDATION_FAILED'],
    ['a month that does not exist', 'sales_bill', '2026-13', 'x.pdf', pdf(), 400, 'REQUEST_VALIDATION_FAILED'],
  ])('refuses %s and leaves nothing behind', async (_what, kind, period, name, bytes, status, reason) => {
    const before = onDisk();
    const res = await send('customer', kind, [['good.pdf', pdf()], [name, bytes]], 'alpha', period);
    expect([res.status, reasonOf(res)]).toEqual([status, reason]);
    expect(onDisk()).toBe(before);
  });

  it('refuses a form without a file or with too many', async () => {
    expect(reasonOf(await send('customer', 'other', []))).toBe('PORTAL_UPLOAD_MULTIPART_INVALID');
    const before = onDisk();
    expect((await send('customer', 'other', Array.from({ length: 21 }, (_, i): [string, Buffer] => [`${i}.pdf`, pdf()]))).status).toBe(400);
    expect(onDisk()).toBe(before);
  });

  it('shows the customer their own papers only, by month', async () => {
    await sent('betaCustomer', 'other', 'beta-only.pdf', 'beta');
    const list = (await inCompany('customer', 'get', '/uploads?pageSize=100')).body as PortalUploadListResponse;
    expect(list.data.some((f) => f.fileName === 'beta-only.pdf')).toBe(false);
    expect((await inCompany('customer', 'get', '/uploads', 'beta')).status).toBe(403);
    const summary = (await inCompany('customer', 'get', '/summary')).body as PortalSummaryView;
    expect(summary.accountant).toContain('portal');
    expect(summary.months).toHaveLength(6);
    expect(summary.counts.new).toBe(list.counts.new);
    const id = list.data[0]!.id;
    expect((await inCompany('betaCustomer', 'get', `/uploads/${id}/content`, 'beta')).status).toBe(404);
  });

  it('gives back the same bytes with safe headers', async () => {
    const bytes = pdf();
    const id = await sent('customer', 'other', 'पैन कार्ड.pdf', 'alpha', bytes);
    const res = await binary(inCompany('staff', 'get', `/uploads/${id}/content?inline=1`));
    expect(bytes.equals(res.body as Buffer)).toBe(true);
    expect(res.headers['content-disposition']).toMatch(/^inline; filename\*=UTF-8''/);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('lets the sender remove a paper until the accountant is done with it', async () => {
    const id = await sent('customer', 'other', 'oops.pdf');
    expect((await inCompany('intern', 'delete', `/uploads/${id}`)).status).toBe(403);
    expect((await inCompany('customer', 'delete', `/uploads/${id}`)).status).toBe(204);
    expect((await inCompany('customer', 'delete', `/uploads/${id}`)).status).toBe(404);
    const kept = await sent('customer', 'other', 'kept.pdf');
    await inCompany('staff', 'post', '/uploads/status').send({ ids: [kept], status: 'done' }).expect(200);
    expect(reasonOf(await inCompany('customer', 'delete', `/uploads/${kept}`))).toBe('PORTAL_UPLOAD_REMOVE_NOT_ALLOWED');
  });
});

describe('the accountant works through the papers', () => {
  it('sees papers of every customer in reach, and staff only their own', async () => {
    const all = (await atFirm('owner', 'get', '/uploads?pageSize=100')).body as PracticeUploadListResponse;
    expect(new Set(all.data.map((f) => f.company.name))).toEqual(new Set(['Alpha Traders', 'Beta / Stores']));
    expect(JSON.stringify(all)).not.toContain('storage');
    const mine = (await atFirm('staff', 'get', '/uploads?pageSize=100')).body as PracticeUploadListResponse;
    expect(new Set(mine.data.map((f) => f.company.name))).toEqual(new Set(['Alpha Traders']));
    expect(((await atFirm('otherOwner', 'get', '/uploads')).body as PracticeUploadListResponse).total).toBe(0);
    const found = (await atFirm('owner', 'get', `/uploads?companyId=${company.beta}&status=new&search=beta-only`)).body as PracticeUploadListResponse;
    expect(found.data.map((f) => f.fileName)).toEqual(['beta-only.pdf']);
  });

  it('asks for a paper again with a reason the customer reads', async () => {
    const id = await sent('customer', 'sales_bill', 'blurred.png', 'alpha', png());
    expect((await inCompany('customer', 'post', '/uploads/status').send({ ids: [id], status: 'done' })).status).toBe(403);
    expect((await inCompany('staff', 'post', '/uploads/status').send({ ids: [id], status: 'resend' })).status).toBe(400);
    expect((await inCompany('staff', 'post', '/uploads/status').send({ ids: [id], status: 'resend', reason: 'The photo is blurred.' })).body).toEqual({ updated: 1 });
    const list = (await inCompany('customer', 'get', '/uploads?status=resend')).body as PortalUploadListResponse;
    expect(list.data.map((f) => [f.id, f.statusReason])).toEqual([[id, 'The photo is blurred.']]);
    expect((await inCompany('staff', 'post', '/uploads/status').send({ ids: [id, randomUUID()], status: 'done' })).status).toBe(404);
  });

  it('turns a customer file into a bank statement once', async () => {
    const bank = await db.query<{ id: string }>(`INSERT INTO bank_accounts (company_id, name, account_number, ifsc) VALUES ($1, 'HDFC', $2, 'HDFC0000001') RETURNING id`, [company.alpha, String(Date.now())]);
    const id = await sent('customer', 'bank_statement', 'nov.csv', 'alpha', Buffer.from(`Date,Narration,Amount\n01/11/2026,${randomUUID()},100\n`));
    const res = await inCompany('staff', 'post', `/uploads/${id}/use`).send({ as: 'statement', bankAccountId: bank.rows[0]!.id });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ status: 'done', used: { as: 'statement' } });
    const made = await db.query<{ company_id: string }>('SELECT company_id FROM statement_uploads WHERE id = $1', [(res.body as { used: { id: string } }).used.id]);
    expect(made.rows[0]!.company_id).toBe(company.alpha);
    expect(reasonOf(await inCompany('staff', 'post', `/uploads/${id}/use`).send({ as: 'expense_receipt' }))).toBe('PORTAL_UPLOAD_ALREADY_USED');
    // Put to use: it stays done.
    expect((await inCompany('staff', 'post', '/uploads/status').send({ ids: [id], status: 'new' })).body).toEqual({ updated: 0 });
  });

  it('turns a customer file into an expense receipt, and a refused one stays as it was', async () => {
    const id = await sent('customer', 'expense', 'fuel.pdf');
    const res = await inCompany('staff', 'post', `/uploads/${id}/use`).send({ as: 'expense_receipt' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const xls = await sent('customer', 'expense', 'list.csv', 'alpha', Buffer.from(`a,b\n${randomUUID()},1\n`));
    const before = onDisk();
    expect((await inCompany('staff', 'post', `/uploads/${xls}/use`).send({ as: 'expense_receipt' })).status).toBe(415);
    expect(onDisk()).toBe(before);
    const list = (await inCompany('staff', 'get', '/uploads?search=list.csv')).body as PortalUploadListResponse;
    expect(list.data[0]).toMatchObject({ status: 'new', used: null });
  });

  it('downloads papers of several customers in one ZIP, in folders', async () => {
    const alpha = await sent('customer', 'sales_bill', 'zip.pdf');
    const beta = await sent('betaCustomer', 'sales_bill', 'zip.pdf', 'beta');
    const res = await binary(atFirm('owner', 'post', '/uploads/download').send({ ids: [alpha, beta] }));
    expect(res.status).toBe(200);
    const text = (res.body as Buffer).toString('latin1');
    expect(text).toContain(`Alpha Traders/${PERIOD}/Sales bills/zip.pdf`);
    expect(text).toContain(`Beta - Stores/${PERIOD}/Sales bills/zip.pdf`);
    expect((await atFirm('staff', 'post', '/uploads/download').send({ ids: [alpha, beta] })).status).toBe(404);
    expect((await binary(inCompany('customer', 'post', '/uploads/download').send({ ids: [alpha] }))).status).toBe(200);
  });

  it('also shows the papers in Files, to people who may see them', async () => {
    const files = await request(app.server).get('/api/v1/files?folder=customer_uploads&pageSize=100').set('Authorization', `Bearer ${tokens.owner}`).set('X-Company-Id', company.alpha);
    expect(files.status).toBe(200);
    expect((files.body as { data: { source: string }[] }).data.every((f) => f.source === 'portal')).toBe(true);
    expect((files.body as { total: number }).total).toBeGreaterThan(3);
  });
});

describe('the list of customers', () => {
  const list = async (who: Who, query = ''): Promise<PracticeCustomerListResponse> => {
    const res = await atFirm(who, 'get', `/customers?period=${PERIOD}${query}`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body as PracticeCustomerListResponse;
  };

  it('counts new papers, what was sent this month and who can sign in', async () => {
    const all = await list('owner', '&sort=most_new');
    expect(all.totals).toMatchObject({ customers: 3, nothingSent: 1, noLogin: 0 });
    const alpha = all.data.find((c) => c.id === company.alpha)!;
    expect(alpha.sent.sales_bill).toBeGreaterThan(0);
    expect(alpha.newPapers).toBeGreaterThan(0);
    expect(alpha.lastSignInAt).not.toBeNull();
    expect((await list('owner', '&show=nothing_sent')).data.map((c) => c.name)).toEqual(['Spare Co']);
    expect((await list('staff')).data.map((c) => c.name)).toEqual(['Alpha Traders']);
  });

  it('searches, pages and filters by size', async () => {
    expect((await list('owner', '&search=beta')).data.map((c) => c.name)).toEqual(['Beta / Stores']);
    expect((await list('owner', '&search=%25')).data).toEqual([]);
    const second = await list('owner', '&pageSize=1&page=2');
    expect([second.total, second.totalPages, second.data[0]!.name]).toEqual([3, 3, 'Beta / Stores']);
    const set = await atFirm('owner', 'put', '/customers/size').send({ companyIds: [company.alpha, company.beta], size: 'large' });
    expect(set.body).toEqual({ updated: 2 });
    expect((await list('owner', '&size=large')).total).toBe(2);
    expect((await list('owner', '&size=unset')).data.map((c) => c.name)).toEqual(['Spare Co']);
    expect((await atFirm('staff', 'put', '/customers/size').send({ companyIds: [company.beta], size: 'small' })).status).toBe(404);
  });
});

describe('alerts', () => {
  it('tells the assigned staff about new papers and the customer about ones to send again', async () => {
    const { runJob } = await import('../../src/modules/notifications/notifications.service.js');
    const pool = new Pool({ connectionString: process.env['DATABASE_URL'], max: 2 });
    const told = async () =>
      (await db.query<{ user_id: string; kind: string; link: { to: string } }>(`SELECT user_id, kind, link FROM notifications WHERE company_id = $1 AND kind LIKE 'papers%'`, [company.alpha])).rows.map((r) => [r.user_id, r.kind, r.link.to]);
    try {
      await runJob(pool, { kind: 'papers', at: '2026-12-01T00:00:00Z', event: { kind: 'papers_sent', companyId: company.alpha, actorId: customerId, count: 3, period: PERIOD } });
      await runJob(pool, { kind: 'papers', at: '2026-12-01T00:01:00Z', event: { kind: 'papers_sent', companyId: company.alpha, actorId: customerId, count: 2, period: PERIOD } });
      expect(await told()).toEqual([[ids.staff, 'papers_sent', 'practicePapers']]);
      await runJob(pool, { kind: 'papers', at: '2026-12-01T00:02:00Z', event: { kind: 'papers_resend', companyId: company.alpha, actorId: ids.staff, count: 1, period: PERIOD } });
      const again = (await told()).filter(([, kind]) => kind === 'papers_resend');
      expect(again).toContainEqual([customerId, 'papers_resend', 'papers']);
      expect(again.some(([user]) => user === ids.staff)).toBe(false);
    } finally {
      await pool.end();
    }
  });
});

describe('when the firm stops looking after a customer', () => {
  it('loses the papers and the logins, and the customer keeps theirs', async () => {
    await db.query(`UPDATE ca_firm_clients SET status = 'ended' WHERE company_id = $1`, [company.beta]);
    expect(((await atFirm('owner', 'get', `/uploads?companyId=${company.beta}`)).body as PracticeUploadListResponse).total).toBe(0);
    expect((await atFirm('owner', 'get', `/customers/${company.beta}/logins`)).status).toBe(404);
    expect((await inCompany('owner', 'get', '/uploads', 'beta')).status).toBe(403);
    expect((await inCompany('betaCustomer', 'get', '/uploads', 'beta')).status).toBe(200);
  });
});
