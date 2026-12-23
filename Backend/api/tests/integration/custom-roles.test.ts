import type { PartnerClientRoles, RoleCatalogue, RoleCatalogueItem } from '@books/shared';
import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DEMO_PASSWORD, demoEmail } from './helpers/live-env.js';
import { createForeignFixtures, createScopedUser, FIXTURE_PASSWORD, type ForeignFixtures } from './helpers/t0209-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';

/**
 * T-5305 (M48): roles a company or firm makes for itself, and what a partner offers its clients, through the real API.
 * The suite makes its own partners, firms, companies and people, so nothing here touches the demo customers.
 */
interface Person {
  userId: string;
  token: string;
}
type World = ForeignFixtures & Record<'partner' | 'firmOwner' | 'firmManager' | 'owner' | 'sales' | 'auditor', Person>;
interface Reply {
  status: number;
  reason: string | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each test asserts the shape it expects
  body: any;
}

let app: FastifyInstance;
let db: Client;
let w: World;
let other: World;
const run = Date.now().toString(36);

async function login(email: string, password: string): Promise<string> {
  const res = await request(app.server).post('/api/v1/auth/login').send({ email, password });
  if (res.status !== 200) throw new Error(`login: ${res.status}`);
  return (res.body as { accessToken: string }).accessToken;
}

async function call(who: Person | string, method: 'get' | 'post' | 'put' | 'delete', path: string, body?: object, headers: Record<string, string> = {}): Promise<Reply> {
  const token = typeof who === 'string' ? who : who.token;
  const req = request(app.server)[method](`/api/v1${path}`).set('authorization', `Bearer ${token}`).set('idempotency-key', randomUUID()).set(headers);
  const res = body === undefined ? await req : await req.send(body);
  return { status: res.status, reason: res.body?.error?.reason ?? null, body: res.body };
}

async function newWorld(tag: string): Promise<World> {
  const ids = await createForeignFixtures(db, `${tag}-${run}`);
  const person = async (name: string, roleSlug: string, scopeType: 'partner' | 'ca_firm' | 'company', scopeId: string): Promise<Person> => {
    const user = await createScopedUser(db, { tag: `${tag}-${name}`, roleSlug, scopeType, scopeId });
    return { userId: user.userId, token: await login(user.email, FIXTURE_PASSWORD) };
  };
  const [partner, firmOwner, firmManager, owner, sales, auditor] = await Promise.all([
    person('partner', 'partner-admin', 'partner', ids.foreignPartnerId),
    person('firm', 'ca-owner', 'ca_firm', ids.foreignCaFirmId),
    person('manager', 'ca-manager', 'ca_firm', ids.foreignCaFirmId),
    person('owner', 'business-owner', 'company', ids.foreignCompanyId),
    person('sales', 'sales-user', 'company', ids.foreignCompanyId),
    person('auditor', 'auditor', 'company', ids.foreignCompanyId),
  ]);
  return { ...ids, partner, firmOwner, firmManager, owner, sales, auditor };
}

const rolesPath = (world: World) => `/companies/${world.foreignCompanyId}/roles`;
const firmPath = (world: World) => `/ca-firms/${world.foreignCaFirmId}/roles`;
const setRoles = (world: World, target: Person, roleIds: string[], by: Person = world.owner) =>
  call(by, 'put', `/companies/${world.foreignCompanyId}/members/${target.userId}/roles`, { roleIds });
const keysOf = async (person: Person): Promise<string[]> => (await call(person, 'get', '/me/permissions')).body.permissions;

async function catalogue(world: World): Promise<RoleCatalogue> {
  const res = await call(world.owner, 'get', rolesPath(world));
  expect(res.status).toBe(200);
  return res.body;
}
const builtIn = async (world: World, name: string): Promise<RoleCatalogueItem> => (await catalogue(world)).roles.find((r) => r.kind === 'built_in' && r.name === name)!;

async function makeRole(name: string, permissionKeys: string[], over: object = {}, world = w): Promise<RoleCatalogueItem> {
  const res = await call(world.owner, 'post', rolesPath(world), { name, permissionKeys, ...over });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return (res.body as RoleCatalogue).roles.find((r) => r.name === name)!;
}

beforeAll(async () => {
  const { buildApp } = await import('../../src/app.js');
  app = await readyTestApp(buildApp());
  db = new Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await db.connect();
  w = await newWorld('cr1');
  other = await newWorld('cr2');
}, 60_000);
afterAll(async () => {
  await db?.end();
  await app?.close();
});

describe('a company makes its own role', () => {
  it('copies a built-in role, adds the home page and the page behind each action, and records it', async () => {
    const from = await builtIn(w, 'Sales User');
    const role = await makeRole('Counter sales', ['sales.create', 'sales.print', 'masters.view'], { description: 'Front desk', basedOnRoleId: from.id });
    expect(role).toMatchObject({ kind: 'own', description: 'Front desk', basedOnName: 'Sales User', memberCount: 0, offered: true, withinReach: true, version: 1 });
    expect(role.permissionKeys).toEqual(['company.view', 'masters.view', 'sales.create', 'sales.print', 'sales.view']);
    const { rows } = await db.query<{ company_id: string; summary: { name: string } }>("SELECT company_id, summary FROM audit_log WHERE action = 'rbac.custom_role_created' AND entity_id::text = $1", [role.id]);
    expect(rows).toEqual([expect.objectContaining({ company_id: w.foreignCompanyId, summary: expect.objectContaining({ name: 'Counter sales' }) })]);
  });

  it('gives exactly those rights to a person, and a change to the role reaches them at once', async () => {
    const before = await builtIn(w, 'Sales User');
    const role = await makeRole('Bills only', ['sales.create', 'sales.edit']);
    expect(await keysOf(w.sales)).toContain('sales.share');
    expect((await setRoles(w, w.sales, [role.id])).status).toBe(200);
    expect(await keysOf(w.sales)).toEqual(['company.view', 'sales.create', 'sales.edit', 'sales.view']);

    const saved = await call(w.owner, 'put', `${rolesPath(w)}/${role.id}`, { name: 'Bills, reading', permissionKeys: ['sales.view'], expectedVersion: 1 });
    expect(saved.status).toBe(200);
    expect((saved.body as RoleCatalogue).roles.find((r) => r.id === role.id)).toMatchObject({ name: 'Bills, reading', version: 2, memberCount: 1 });
    expect(await keysOf(w.sales)).toEqual(['company.view', 'sales.view']);

    expect((await call(w.owner, 'delete', `${rolesPath(w)}/${role.id}`)).reason).toBe('CUSTOM_ROLE_IN_USE');
    expect((await setRoles(w, w.sales, [before.id])).status).toBe(200);
    const gone = await call(w.owner, 'delete', `${rolesPath(w)}/${role.id}`);
    expect(gone.status).toBe(200);
    expect((gone.body as RoleCatalogue).roles.some((r) => r.id === role.id)).toBe(false);
  });

  it('refuses a right the person does not hold, and people who may not make roles', async () => {
    const mine = await catalogue(w);
    expect(mine.can).toEqual({ create: true, edit: true, delete: true });
    expect(mine.grantableKeys).not.toContain('plans.view');
    expect((await call(w.owner, 'post', rolesPath(w), { name: 'Too much', permissionKeys: ['sales.view', 'plans.view'] })).reason).toBe('RBAC_ROLE_EXCEEDS_GRANTOR');
    expect((await call(w.owner, 'post', rolesPath(w), { name: 'Empty', permissionKeys: [] })).status).toBe(400);
    expect((await call(w.sales, 'post', rolesPath(w), { name: 'Mine', permissionKeys: ['sales.view'] })).reason).toBe('RBAC_PERMISSION_MISSING');
    // The firm that keeps the books does not manage the company's own people.
    await db.query('INSERT INTO ca_firm_clients (ca_firm_id, company_id, partner_id) VALUES ($1, $2, $3)', [w.foreignCaFirmId, w.foreignCompanyId, w.foreignPartnerId]);
    const viaFirm = await call(w.firmOwner, 'post', rolesPath(w), { name: 'Firm made', permissionKeys: ['sales.view'] }, { 'x-company-id': w.foreignCompanyId });
    expect(viaFirm.reason).toBe('USERS_MANAGED_BY_CLIENT');
  });

  it('lets a person with limited rights change only roles within their own reach', async () => {
    const big = await makeRole('Everything on banking', ['banking.create', 'banking.approve']);
    const deputy = await makeRole('Deputy', ['roles.view', 'roles.create', 'roles.edit', 'roles.delete', 'sales.view', 'sales.create']);
    const salesRole = await builtIn(w, 'Sales User');
    expect((await setRoles(w, w.sales, [deputy.id])).status).toBe(200);
    const list = await call(w.sales, 'get', rolesPath(w));
    expect((list.body as RoleCatalogue).roles.find((r) => r.id === big.id)?.withinReach).toBe(false);
    expect((await call(w.sales, 'put', `${rolesPath(w)}/${big.id}`, { name: 'Weaker', permissionKeys: ['sales.view'], expectedVersion: 1 })).reason).toBe('RBAC_ROLE_EXCEEDS_GRANTOR');
    expect((await call(w.sales, 'delete', `${rolesPath(w)}/${big.id}`)).reason).toBe('RBAC_ROLE_EXCEEDS_GRANTOR');
    // Nor can they raise the role they hold themselves.
    expect((await call(w.sales, 'put', `${rolesPath(w)}/${deputy.id}`, { name: 'Deputy', permissionKeys: ['roles.edit', 'banking.view'], expectedVersion: 1 })).reason).toBe('RBAC_ROLE_EXCEEDS_GRANTOR');
    expect((await setRoles(w, w.sales, [salesRole.id])).status).toBe(200);
  });

  it('guards names, old copies and built-in roles', async () => {
    const role = await makeRole('Stock clerk', ['inventory.view']);
    const post = (name: string) => call(w.owner, 'post', rolesPath(w), { name, permissionKeys: ['sales.view'] });
    expect((await post('stock CLERK')).reason).toBe('CUSTOM_ROLE_NAME_TAKEN');
    expect((await post('auditor')).reason).toBe('CUSTOM_ROLE_NAME_TAKEN');
    const put = (id: string, name: string, expectedVersion = 1) => call(w.owner, 'put', `${rolesPath(w)}/${id}`, { name, permissionKeys: ['inventory.view'], expectedVersion });
    expect((await put(role.id, 'Auditor')).reason).toBe('CUSTOM_ROLE_NAME_TAKEN');
    expect((await put(role.id, 'Stock helper', 7)).reason).toBe('CUSTOM_ROLE_VERSION_CONFLICT');
    expect((await put((await builtIn(w, 'Auditor')).id, 'My auditor')).reason).toBe('RBAC_SYSTEM_ROLE_NOT_EDITABLE');
    expect((await call(w.owner, 'delete', `${rolesPath(w)}/${(await builtIn(w, 'Auditor')).id}`)).reason).toBe('RBAC_SYSTEM_ROLE_NOT_EDITABLE');
  });

  it('never leaves the company without someone who can manage its users', async () => {
    const all = (await catalogue(other)).grantableKeys;
    const boss = await makeRole('Second owner', all, {}, other);
    expect((await setRoles(other, other.owner, [boss.id])).status).toBe(200);
    const weaker = { name: 'Second owner', permissionKeys: all.filter((k) => k !== 'users.edit'), expectedVersion: 1 };
    expect((await call(other.owner, 'put', `${rolesPath(other)}/${boss.id}`, weaker)).reason).toBe('RBAC_LAST_ADMINISTRATOR');
    expect((await setRoles(other, other.owner, [(await builtIn(other, 'Business Owner')).id])).status).toBe(200);
  });

  it('keeps a role that an approval rule or an open invitation needs', async () => {
    const role = await makeRole('Second checker', ['sales.view', 'sales.approve', 'purchase.approve']);
    const options = await call(w.owner, 'get', '/settings/approval-rules');
    expect(options.body.roleOptions.some((r: { id: string }) => r.id === role.id)).toBe(true);
    const rule = await call(w.owner, 'post', '/settings/approval-rules', {
      name: 'Big invoices', route: 'company', documentType: 'sales_invoice', minAmount: '1000.00', maxAmount: null, isActive: true, roleIds: [role.id],
    });
    expect(rule.status, JSON.stringify(rule.body)).toBe(201);
    const put = (permissionKeys: string[], expectedVersion: number) => call(w.owner, 'put', `${rolesPath(w)}/${role.id}`, { name: 'Second checker', permissionKeys, expectedVersion });
    expect((await put(['sales.view'], 1)).reason).toBe('CUSTOM_ROLE_NEEDED_BY_RULE');
    expect((await put(['sales.approve'], 1)).status).toBe(200);
    expect((await call(w.owner, 'delete', `${rolesPath(w)}/${role.id}`)).reason).toBe('CUSTOM_ROLE_NEEDED_BY_RULE');
    expect((await call(w.owner, 'delete', `/settings/approval-rules/${rule.body.rules[0].id}`)).status).toBe(200);

    const invite = await call(w.owner, 'post', `/companies/${w.foreignCompanyId}/invitations`, { email: `cr-${run}@test.local`, fullName: 'New Checker', phone: '+919876543210', roleIds: [role.id] });
    expect(invite.status, JSON.stringify(invite.body)).toBe(201);
    expect((await call(w.owner, 'delete', `${rolesPath(w)}/${role.id}`)).reason).toBe('CUSTOM_ROLE_INVITED');
    expect((await call(w.owner, 'post', `/companies/${w.foreignCompanyId}/invitations/${invite.body.id}/revoke`)).status).toBe(200);
    expect((await call(w.owner, 'delete', `${rolesPath(w)}/${role.id}`)).status).toBe(200);
  });
});

describe('one company never reaches another company\'s roles', () => {
  it('hides them, refuses to give them, and refuses to change them', async () => {
    const role = await makeRole('Only ours', ['sales.view']);
    expect((await catalogue(other)).roles.some((r) => r.id === role.id)).toBe(false);
    expect((await call(other.owner, 'get', '/roles')).body.some((r: { id: string }) => r.id === role.id)).toBe(false);
    expect((await call(w.owner, 'get', '/roles')).body.some((r: { id: string }) => r.id === role.id)).toBe(true);
    expect((await call(other.owner, 'get', `/roles/${role.id}`)).reason).toBe('RBAC_ROLE_NOT_FOUND');
    const body = { name: 'Taken over', permissionKeys: ['sales.view'], expectedVersion: 1 };
    expect((await call(other.owner, 'put', `${rolesPath(other)}/${role.id}`, body)).reason).toBe('RBAC_ROLE_NOT_FOUND');
    expect((await call(other.owner, 'delete', `${rolesPath(other)}/${role.id}`)).reason).toBe('RBAC_ROLE_NOT_FOUND');
    expect((await call(other.owner, 'put', `/roles/${role.id}/permissions`, { permissionKeys: ['sales.view'] })).reason).toBe('RBAC_ROLE_NOT_FOUND');
    expect((await call(other.owner, 'put', `${rolesPath(w)}/${role.id}`, body)).status).toBe(403);
    expect((await setRoles(other, other.sales, [role.id])).reason).toBe('USERS_ROLE_NOT_ASSIGNABLE');
    const direct = { roleId: role.id, scopeType: 'company', scopeId: other.foreignCompanyId };
    expect((await call(other.owner, 'post', `/users/${other.sales.userId}/role-assignments`, direct)).reason).toBe('RBAC_ROLE_SCOPE_MISMATCH');
  });

  it('is refused by the database too', async () => {
    const role = await makeRole('Only ours too', ['sales.view']);
    await expect(
      db.query("INSERT INTO user_role_assignments (user_id, role_id, scope_type, scope_id) VALUES ($1, $2, 'company', $3)", [other.sales.userId, role.id, other.foreignCompanyId]),
    ).rejects.toThrow(/another company or firm/);
  });
});

describe('a CA firm makes its own role', () => {
  it('is for its owner, and stays inside the firm', async () => {
    const make = (who: Person, headers = {}) => call(who, 'post', firmPath(w), { name: 'Reviewer', permissionKeys: ['sales.view', 'sales.approve'] }, headers);
    const made = await make(w.firmOwner);
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const role = (made.body as RoleCatalogue).roles.find((r) => r.name === 'Reviewer')!;
    expect(role.kind).toBe('own');
    expect((await make(w.firmManager)).status).toBe(403);
    expect((await make(w.partner)).status).toBe(403);
    expect((await call(other.firmOwner, 'get', firmPath(w))).status).toBeGreaterThanOrEqual(403);
    expect((await call(other.firmOwner, 'get', firmPath(other))).body.roles.some((r: { id: string }) => r.id === role.id)).toBe(false);
    const give = await call(w.firmOwner, 'put', `/ca-firms/${w.foreignCaFirmId}/members/${w.firmManager.userId}/roles`, { roleIds: [role.id] });
    expect(give.status, JSON.stringify(give.body)).toBe(200);
    // A company's approval rule cannot name it: the company may change firm.
    expect((await call(w.owner, 'get', '/settings/approval-rules')).body.roleOptions.some((r: { id: string }) => r.id === role.id)).toBe(false);
  });
});

describe('a partner chooses the roles its clients may hand out', () => {
  const path = (world: World) => `/partners/${world.foreignPartnerId}/client-roles`;

  it('stops new uses only, keeps the owner role, and touches no other partner', async () => {
    const list = (await call(w.partner, 'get', path(w))).body as PartnerClientRoles;
    expect(list.canEdit).toBe(true);
    const id = (name: string) => list.roles.find((r) => r.name === name)!.id;
    expect(list.roles.find((r) => r.name === 'Business Owner')).toMatchObject({ offered: true, alwaysOffered: true });
    expect((await call(w.partner, 'put', path(w), { blockedRoleIds: [id('Business Owner')] })).reason).toBe('CLIENT_ROLE_ALWAYS_OFFERED');
    const saved = await call(w.partner, 'put', path(w), { blockedRoleIds: [id('Auditor')] });
    expect((saved.body as PartnerClientRoles).roles.find((r) => r.name === 'Auditor')?.offered).toBe(false);

    expect((await builtIn(w, 'Auditor')).offered).toBe(false);
    expect((await builtIn(other, 'Auditor')).offered).toBe(true);
    const assignable = await call(w.owner, 'get', `/companies/${w.foreignCompanyId}/assignable-roles`);
    expect(assignable.body.find((r: { name: string }) => r.name === 'Auditor')).toMatchObject({ assignable: false, reason: 'NOT_OFFERED' });
    expect((await setRoles(w, w.sales, [id('Auditor')])).reason).toBe('USERS_ROLE_NOT_ASSIGNABLE');
    const invite = { email: `aud-${run}@test.local`, fullName: 'New Auditor', phone: '+919876543210', roleIds: [id('Auditor')] };
    expect((await call(w.owner, 'post', `/companies/${w.foreignCompanyId}/invitations`, invite)).reason).toBe('USERS_ROLE_NOT_ASSIGNABLE');
    const direct = { roleId: id('Auditor'), scopeType: 'company', scopeId: w.foreignCompanyId };
    expect((await call(w.owner, 'post', `/users/${w.sales.userId}/role-assignments`, direct)).reason).toBe('USERS_ROLE_NOT_ASSIGNABLE');
    // The auditor who is already there keeps the role, also when a second one is added.
    expect((await setRoles(w, w.auditor, [id('Auditor'), id('Sales User')])).status).toBe(200);

    expect((await call(w.partner, 'put', path(w), { blockedRoleIds: [] })).status).toBe(200);
    expect((await builtIn(w, 'Auditor')).offered).toBe(true);
  });

  it('is closed to other partners, firms and companies', async () => {
    for (const who of [other.partner, w.owner, w.firmOwner]) {
      expect((await call(who, 'put', path(w), { blockedRoleIds: [] })).status).toBeGreaterThanOrEqual(403);
    }
    const platform = await login(demoEmail('super-admin'), DEMO_PASSWORD);
    expect((await call(platform, 'get', path(w), undefined, { 'x-scope': 'platform' })).status).toBe(200);
  });
});
