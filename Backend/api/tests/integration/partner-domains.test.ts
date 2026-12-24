import type { FastifyInstance } from 'fastify';
import type { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import './helpers/files-env.js';
import { demoEmail, DEMO_PASSWORD } from './helpers/live-env.js';
import { readyTestApp } from './helpers/test-app.js';
import type * as DbClient from '../../src/db/client.js';
import type * as BrandingDomains from '../../src/modules/branding/branding.domains.service.js';

/** T-5601: a partner's own web address, and the partner's brand after signing in. DNS answers come from `records`. */
process.env['PLATFORM_BASE_DOMAIN'] = 'app.test';
process.env['WEB_APP_URL'] = 'https://app.test';
process.env['PARTNER_DOMAIN_TARGET'] = 'connect.app.test';

let app: FastifyInstance;
let db: Client;
let superToken: string;
let branding: typeof BrandingDomains;
let pool: typeof DbClient.pool;

const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const PASSWORD = 'Partner@Owner98765';
const records = { txt: new Map<string, string[]>(), cname: new Map<string, string[]>(), a: new Map<string, string[]>() };

interface Owner {
  token: string;
  partnerId: string;
  firmId: string;
  slug: string;
  name: string;
}
let sharma: Owner;
let gupta: Owner;

function call(method: 'get' | 'post' | 'put' | 'delete' | 'patch', path: string, token?: string, headers: Record<string, string> = {}, body?: object) {
  const req = request(app.server)[method](`/api/v1${path}`).set(headers);
  if (token) void req.set('Authorization', `Bearer ${token}`);
  return body ? req.send(body) : req;
}
const asPartner = (o: Owner) => ({ 'X-Scope': `partner:${o.partnerId}` });
const domainPath = (o: Owner) => `/branding/partners/${o.partnerId}/domain`;
const brandAt = async (host: string): Promise<string> => (await call('get', `/public/brand?host=${host}`)).body.brand.name;

async function onboard(label: string): Promise<Owner> {
  const slug = `${label}-${run}`;
  const name = `${label} Books`;
  const made = await call('post', '/admin/partners/onboard', superToken, {}, { name: `${label} ${run}`, slug, brandName: name, owner: { email: `${slug}@test.local`, fullName: 'Asha', phone: '9876543210' } });
  expect(made.status, JSON.stringify(made.body)).toBe(201);
  const { hashToken, generateInvitationToken } = await import('../../src/lib/tokens.js');
  const token = generateInvitationToken();
  await db.query('UPDATE user_invitations SET token_hash = $2 WHERE id = $1', [made.body.invitationId, hashToken(token)]);
  const joined = await call('post', '/auth/invitations/accept', undefined, {}, { token, password: PASSWORD });
  expect(joined.status, JSON.stringify(joined.body)).toBe(200);
  return { token: joined.body.accessToken, partnerId: made.body.partnerId, firmId: made.body.caFirmId, slug, name };
}

/** Sets the address and publishes the records it asks for. */
async function setWithRecords(o: Owner, hostname: string) {
  const set = await call('put', domainPath(o), o.token, asPartner(o), { hostname });
  expect(set.status, JSON.stringify(set.body)).toBe(200);
  for (const r of set.body.domain.records as { type: string; name: string; value: string }[]) records[r.type === 'TXT' ? 'txt' : 'cname'].set(r.name, [r.value]);
  return set.body;
}
const checkNow = (o: Owner) => call('post', `${domainPath(o)}/check`, o.token, asPartner(o));
const dayPasses = () => db.query("UPDATE partner_domains SET last_checked_at = now() - interval '25 hours'");

beforeAll(async () => {
  const pg = await import('pg');
  db = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await db.connect();
  const { dnsLookup } = await import('../../src/modules/branding/branding.dns.js');
  for (const kind of ['txt', 'cname', 'a'] as const) {
    vi.spyOn(dnsLookup, kind).mockImplementation((name) => (records[kind].has(name) ? Promise.resolve(records[kind].get(name)!) : Promise.reject(new Error('ENOTFOUND'))));
  }
  branding = await import('../../src/modules/branding/branding.domains.service.js');
  ({ pool } = await import('../../src/db/client.js'));
  const { buildApp } = await import('../../src/app.js');
  app = buildApp();
  await readyTestApp(app);
  const login = await call('post', '/auth/login', undefined, {}, { email: demoEmail('super-admin'), password: DEMO_PASSWORD });
  superToken = login.body.accessToken;
  sharma = await onboard('sharma');
  gupta = await onboard('gupta');
}, 60_000);

beforeEach(async () => {
  await db.query('DELETE FROM partner_domains');
  for (const kind of Object.values(records)) kind.clear();
});

afterAll(async () => {
  await app.close();
  await db.end();
});

describe('connecting an address', () => {
  const host = `books.sharma-${run}.in`;

  it('waits for both records, then shows the brand there and uses it in links', async () => {
    const empty = await call('get', domainPath(sharma), sharma.token, asPartner(sharma));
    expect(empty.body).toEqual({ defaultUrl: `https://${sharma.slug}.app.test`, hostingReady: true, domain: null });

    const view = await setWithRecords(sharma, `https://${host.toUpperCase()}/`);
    expect(view.domain).toMatchObject({ hostname: host, status: 'waiting', url: `https://${host}` });
    expect(view.domain.records).toMatchObject([
      { type: 'CNAME', name: host, value: 'connect.app.test' },
      { type: 'TXT', name: `_app-verify.${host}` },
    ]);
    expect(JSON.stringify(view).toLowerCase()).not.toContain('vitta');

    // One record is not enough: neither half may be claimed alone.
    records.txt.clear();
    expect((await checkNow(sharma)).body.domain).toMatchObject({ status: 'waiting', records: [{ found: true }, { found: false }] });
    expect(await brandAt(host)).not.toBe(sharma.name);
    expect((await call('get', `/public/brand/domain-check?domain=${host}`)).status).toBe(404);

    await setWithRecords(sharma, host);
    expect((await checkNow(sharma)).body.domain).toMatchObject({ status: 'connected', records: [{ found: true }, { found: true }] });
    expect(await brandAt(host)).toBe(sharma.name);
    expect((await call('get', `/public/brand/domain-check?domain=${host}`)).status).toBe(204);
    expect((await call('get', `/admin/partners/${sharma.partnerId}`, superToken)).body.portalUrl).toBe(`https://${host}`);
    expect((await call('get', '/branding/current', sharma.token, asPartner(sharma))).body.appUrl).toBe(`https://${host}`);
    expect((await call('get', '/public/brand/domain-check?domain=app.test')).status).toBe(204);
    expect((await call('get', '/public/brand/domain-check?domain=stranger.test')).status).toBe(404);
    // The old address keeps working.
    expect(await brandAt(`${sharma.slug}.app.test`)).toBe(sharma.name);

    const log = await db.query("SELECT action FROM audit_log WHERE entity_type = 'partner_domain' AND entity_id = $1 ORDER BY id", [sharma.partnerId]);
    expect(log.rows.map((r: { action: string }) => r.action)).toEqual(expect.arrayContaining(['branding.domain.set', 'branding.domain.connected']));
  });

  it('accepts a bare domain that points at the same server', async () => {
    const view = await setWithRecords(sharma, `sharma-${run}.in`);
    records.cname.clear();
    records.a.set('connect.app.test', ['10.0.0.1', '10.0.0.2']).set(view.domain.hostname, ['10.0.0.9']);
    expect((await checkNow(sharma)).body.domain.status).toBe('waiting');
    records.a.set(view.domain.hostname, ['10.0.0.2']);
    expect((await checkNow(sharma)).body.domain.status).toBe('connected');
  });

  it('gives an address to whoever proves it, and only to them', async () => {
    await call('put', domainPath(gupta), gupta.token, asPartner(gupta), { hostname: host });
    await setWithRecords(sharma, host);
    expect((await checkNow(sharma)).body.domain.status).toBe('connected');
    expect((await checkNow(gupta)).body.domain.status).toBe('waiting');
    expect(await brandAt(host)).toBe(sharma.name);
    await call('delete', domainPath(gupta), gupta.token, asPartner(gupta));
    const taken = await call('put', domainPath(gupta), gupta.token, asPartner(gupta), { hostname: host });
    expect([taken.status, taken.body.error.reason]).toEqual([409, 'BRAND_DOMAIN_TAKEN']);
  });

  it('refuses our own addresses and text that is not a domain', async () => {
    for (const hostname of ['app.test', `${gupta.slug}.app.test`, 'connect.app.test']) {
      expect((await call('put', domainPath(sharma), sharma.token, asPartner(sharma), { hostname })).body.error.reason, hostname).toBe('BRAND_DOMAIN_NOT_ALLOWED');
    }
    expect((await call('put', domainPath(sharma), sharma.token, asPartner(sharma), { hostname: '10.0.0.1' })).status).toBe(400);
    expect((await checkNow(sharma)).body.error.reason).toBe('BRAND_DOMAIN_NOT_SET');
  });

  it('saving the same address again does not disconnect it; changing or removing it does', async () => {
    await setWithRecords(sharma, host);
    await checkNow(sharma);
    expect((await setWithRecords(sharma, host)).domain.status).toBe('connected');
    expect((await setWithRecords(sharma, `accounts.sharma-${run}.in`)).domain.status).toBe('waiting');
    expect(await brandAt(host)).not.toBe(sharma.name);
    expect((await call('delete', domainPath(sharma), sharma.token, asPartner(sharma))).body.domain).toBeNull();
  });

  it('is closed to another partner and to a firm', async () => {
    for (const method of ['get', 'delete'] as const) {
      expect((await call(method, domainPath(gupta), sharma.token, asPartner(sharma))).status).toBe(404);
    }
    expect((await call('put', domainPath(gupta), sharma.token, asPartner(sharma), { hostname: host })).status).toBe(404);
    expect((await call('get', domainPath(sharma), sharma.token, { 'X-Scope': `ca_firm:${sharma.firmId}` })).status).toBe(403);
    expect((await call('put', domainPath(sharma), superToken, {}, { hostname: host })).status).toBe(200);
  });
});

describe('the daily check', () => {
  const host = `daily.sharma-${run}.in`;

  it('connects a waiting address by itself', async () => {
    await setWithRecords(sharma, host);
    expect(await branding.recheckAll(pool)).toEqual({ checked: 1, connected: 1, failed: 0 });
    expect(await brandAt(host)).toBe(sharma.name);
    // Looked at once a day from then on.
    expect((await branding.recheckAll(pool)).checked).toBe(0);
  });

  it('forgives two bad days, then goes back to the sub-domain', async () => {
    await setWithRecords(sharma, host);
    await checkNow(sharma);
    records.cname.clear();
    for (const status of ['problem', 'problem']) {
      await dayPasses();
      await branding.recheckAll(pool);
      expect((await call('get', domainPath(sharma), sharma.token, asPartner(sharma))).body.domain.status).toBe(status);
      // Pressing "check now" adds no bad days.
      await checkNow(sharma);
      await checkNow(sharma);
      expect(await brandAt(host)).toBe(sharma.name);
    }
    await dayPasses();
    await branding.recheckAll(pool);
    expect((await call('get', domainPath(sharma), sharma.token, asPartner(sharma))).body.domain.status).toBe('waiting');
    expect(await brandAt(host)).not.toBe(sharma.name);
    expect((await call('get', '/branding/current', sharma.token, asPartner(sharma))).body.appUrl).toBe(`https://${sharma.slug}.app.test`);
  });
});

describe('the brand after signing in', () => {
  it('follows the place the person works in, with no permission needed', async () => {
    const name = async (token: string, headers: Record<string, string>) => (await call('get', '/branding/current', token, headers)).body.brand?.name;
    const platform = await name(superToken, {});
    expect(await name(sharma.token, asPartner(sharma))).toBe(sharma.name);
    expect(await name(sharma.token, { 'X-Scope': `ca_firm:${sharma.firmId}` })).toBe(sharma.name);
    expect(platform).not.toBe(sharma.name);
    const client = await call('post', `/ca-firms/${sharma.firmId}/clients/bulk`, sharma.token, asPartner(sharma), { dryRun: false, rows: [{ name: `Client ${run}`, stateCode: '27' }] });
    expect(client.status, JSON.stringify(client.body)).toBe(200);
    const { rows } = await db.query<{ id: string }>('SELECT id FROM companies WHERE name = $1', [`Client ${run}`]);
    expect(await name(sharma.token, { 'X-Company-Id': rows[0]!.id })).toBe(sharma.name);
    expect((await call('get', '/branding/current')).status).toBe(401);
    expect((await call('get', '/branding/current', gupta.token, { 'X-Company-Id': rows[0]!.id })).status).toBe(403);
  });

  it('names the authenticator entry after the firm, by address or by place of work', async () => {
    const issuer = async (headers: Record<string, string>) => new URL((await call('post', '/auth/mfa/enroll', sharma.token, headers, { password: PASSWORD })).body.otpauthUrl).searchParams.get('issuer');
    expect(await issuer({ Origin: 'https://app.test', ...asPartner(sharma) })).toBe(sharma.name);
    expect(await issuer({ Origin: `https://${gupta.slug}.app.test`, ...asPartner(sharma) })).toBe(gupta.name);
    expect(await issuer({})).not.toBeNull();
  });

  it('shows the platform again while the partner is suspended', async () => {
    const host = `off.sharma-${run}.in`;
    await setWithRecords(sharma, host);
    await checkNow(sharma);
    await db.query("UPDATE partners SET status = 'suspended' WHERE id = $1", [sharma.partnerId]);
    try {
      expect(await brandAt(host)).not.toBe(sharma.name);
      expect((await call('get', '/branding/current', sharma.token, { 'X-Scope': `ca_firm:${sharma.firmId}` })).body.brand.name).not.toBe(sharma.name);
    } finally {
      await db.query("UPDATE partners SET status = 'active' WHERE id = $1", [sharma.partnerId]);
    }
  });
});

describe('mail', () => {
  it('links to the own address and sends replies to the firm', async () => {
    const { renderInvitationEmail } = await import('../../src/modules/users/users.invitations.mail.js');
    const { getScopeBrand } = await import('../../src/modules/branding/branding.service.js');
    const host = `mail.sharma-${run}.in`;
    await setWithRecords(sharma, host);
    await checkNow(sharma);
    await db.query('UPDATE brands SET support_email = $2 WHERE partner_id = $1', [sharma.partnerId, 'help@sharma.test']);
    const client = await pool.connect();
    try {
      const brand = await getScopeBrand(client, 'partner', sharma.partnerId);
      const mail = renderInvitationEmail({ to: 'a@b.test', token: 'tok', fullName: 'A', inviterName: 'B', scopeName: 'C', roleNames: [], locale: null, expiresAt: new Date(), brand });
      expect(mail).toMatchObject({ fromName: sharma.name, replyTo: 'help@sharma.test' });
      expect(mail.text).toContain(`https://${host}/accept-invite#token=tok`);
      expect(`${mail.html}${mail.text}`.toLowerCase()).not.toContain('vitta');
      const platform = renderInvitationEmail({ to: 'a@b.test', token: 'tok', fullName: 'A', inviterName: 'B', scopeName: 'C', roleNames: [], locale: null, expiresAt: new Date(), brand: await getScopeBrand(client, 'platform', null) });
      expect(platform.text).toContain('https://app.test/accept-invite#token=tok');
    } finally {
      client.release();
    }
  });
});
