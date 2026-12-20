import { and, eq, isNull, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import type { Pool } from 'pg';

import { SYSTEM_ROLES, type ScopeType } from './permission-matrix.js';
import { seedAccountingDemo } from './seed-accounting.js';
import { seedStatementPostingDemo, seedStatementSettleDemo } from './seed-statement-posting.js';
import { writeStreamToStorage } from '../../lib/file-storage.js';
import { hashPassword } from '../../lib/password.js';
// T-0301 — `mastersService.provisionCompanyDefaults` is called directly here
// (not through `tenancy.service.ts`'s `createCompany`, since this script
// creates companies with Drizzle inserts, not via that service), the same
// way the ticket names as the second required call site. No RLS session-
// variable widening is needed on this connection: table OWNERSHIP would NOT
// be enough on its own — every one of these tables has `FORCE ROW LEVEL
// SECURITY` set, which applies RLS even to the owner. What actually lets
// `db.insert(companies, ...)`, `db.insert(caFirmClients, ...)` above and
// this call work with no session vars set at all is that this whole script
// connects as `books` (`DATABASE_MIGRATION_URL`, see the module doc comment
// below), and `books` is a Postgres SUPERUSER — superuser bypasses RLS
// entirely, regardless of ownership. If `books` is ever downgraded to a
// plain non-superuser owner, this call (and the two above) will start
// failing RLS checks despite still owning the tables.
import * as accountingService from '../../modules/accounting/accounting.service.js';
import * as inventoryProvisioning from '../../modules/inventory/inventory.provisioning.js';
import * as mastersService from '../../modules/masters/masters.service.js';
import * as settingsProvisioning from '../../modules/settings/settings.provisioning.js';
import {
  caFirmClients,
  caFirmClientStaff,
  caFirmMemberships,
  caFirms,
  companies,
  companyMemberships,
  partners,
  roles,
  userRoleAssignments,
  users,
} from '../schema/index.js';
import type * as schema from '../schema/index.js';

export type SeedDb = NodePgDatabase<typeof schema>;

export interface SeedDemoResult {
  partners: number;
  caFirms: number;
  companies: number;
  users: number;
  memberships: number;
  assignments: number;
}

const DEMO_PARTNER_SLUG = 'demo-partner';
const DEMO_PARTNER_NAME = 'Demo Partner';
const DEMO_CA_FIRM_NAME = 'Demo CA Firm';
const DEMO_COMPANY_A_NAME = 'Demo Company A';
const DEMO_COMPANY_B_NAME = 'Demo Company B';
// T-0601 — the practice-access cases (cross-firm, unengaged, revoked, cross-partner).
const DEMO_PARTNER_2_SLUG = 'demo-partner-2';
const DEMO_PARTNER_2_NAME = 'Demo Partner 2';
const DEMO_CA_FIRM_2_NAME = 'Demo CA Firm 2';
const DEMO_COMPANY_C_NAME = 'Demo Company C';
const DEMO_COMPANY_D_NAME = 'Demo Company D';
const DEMO_COMPANY_E_NAME = 'Demo Company E';
const DEMO_COMPANY_F_NAME = 'Demo Company F';
const DEMO_EMAIL_DOMAIN = 'demo.booksERP.test';

/**
 * A small, deterministic demo dataset: one partner, one CA firm, two
 * companies, and one user per system role holding that role in a sensible
 * scope — so the RBAC matrix suite (T-0207) and manual testing have
 * something real to exercise (T-0203).
 *
 * Idempotent: every row is looked up by a natural key before insert, so
 * re-running produces the same rows rather than duplicates (see
 * seed-rbac.ts's comment on why `roles` needs the same select-first
 * treatment instead of `ON CONFLICT` — `user_role_assignments.scope_id` has
 * the identical NULL-uniqueness gap for platform-scoped assignments).
 *
 * Company-scoped demo users are placed in Company A only, so a manual tester
 * (or T-0207) can still use Company B to exercise cross-tenant isolation.
 * Every demo user gets the same fixed, dev-only password (`DEMO_PASSWORD`
 * below, in `ensureDemoUser`) and `status: 'active'` — see that constant's
 * comment for why this stands in for a real invite/registration flow.
 */
/**
 * `pool` is the SAME owner-role pool `db` (drizzle) is built on — passed
 * separately because `mastersService.provisionCompanyDefaults` takes a raw
 * `pg.PoolClient`, not a drizzle handle. Both demo companies are provisioned
 * with the T-0301 default chart of accounts/tax rates/expense categories,
 * so anyone poking at the demo dataset sees the real masters shape, not an
 * empty one.
 */
export async function seedDemo(db: SeedDb, pool: Pool): Promise<SeedDemoResult> {
  const partnerId = await ensurePartner(db);
  const caFirmId = await ensureCaFirm(db, partnerId, DEMO_CA_FIRM_NAME);
  const companyAId = await ensureCompany(db, DEMO_COMPANY_A_NAME, partnerId, caFirmId);
  const companyBId = await ensureCompany(db, DEMO_COMPANY_B_NAME, partnerId, caFirmId);
  await ensureCaFirmClient(db, caFirmId, companyAId, partnerId);
  await ensureCaFirmClient(db, caFirmId, companyBId, partnerId);
  // T-0704: A has a complete profile and a logo; B is left with only a name, to show `completeness.missing`.
  await ensureCompleteProfile(db, companyAId);

  // T-0601: second partner and firm, plus four more companies.
  const partner2Id = await ensurePartner(db, DEMO_PARTNER_2_SLUG, DEMO_PARTNER_2_NAME);
  const caFirm2Id = await ensureCaFirm(db, partnerId, DEMO_CA_FIRM_2_NAME);
  const companyCId = await ensureCompany(db, DEMO_COMPANY_C_NAME, partnerId, caFirm2Id);
  const companyDId = await ensureCompany(db, DEMO_COMPANY_D_NAME, partnerId, null);
  // E: Demo CA Firm's engagement was revoked by the client, so no managing firm remains.
  const companyEId = await ensureCompany(db, DEMO_COMPANY_E_NAME, partnerId, null);
  const companyFId = await ensureCompany(db, DEMO_COMPANY_F_NAME, partner2Id, null);
  await ensureCaFirmClient(db, caFirm2Id, companyCId, partnerId);
  const engagementEId = await ensureCaFirmClient(db, caFirmId, companyEId, partnerId, 'revoked');

  const masterClient = await pool.connect();
  try {
    for (const id of [companyAId, companyBId, companyCId, companyDId, companyEId, companyFId]) {
      await mastersService.provisionCompanyDefaults(masterClient, id);
      await accountingService.provisionCompanyDefaults(masterClient, id);
      await inventoryProvisioning.provisionCompanyDefaults(masterClient, id);
      await settingsProvisioning.provisionCompanyDefaults(masterClient, id);
    }
    // T-0901: Demo Company D reviews internally (T-1002 / T-1103 live checks). Only while untouched, so a re-seed keeps later edits.
    await masterClient.query(
      `UPDATE company_settings SET review_policy = 'internal' WHERE company_id = $1 AND version = 1 AND review_policy = 'auto'`,
      [companyDId],
    );
  } finally {
    masterClient.release();
  }

  let membershipCount = 0;
  let assignmentCount = 0;

  for (const role of SYSTEM_ROLES) {
    const userId = await ensureDemoUser(db, role.slug, role.name);

    const roleRow = await db
      .select({ id: roles.id })
      .from(roles)
      .where(and(eq(roles.slug, role.slug), isNull(roles.partnerId)))
      .limit(1);
    const roleId = roleRow[0]?.id;
    if (!roleId) {
      throw new Error(`Role "${role.slug}" was not found — run the RBAC seed before the demo seed.`);
    }

    const scopeId = demoScopeIdFor(role.scopeType, { partnerId, caFirmId, companyId: companyAId });
    await ensureAssignment(db, { userId, roleId, scopeType: role.scopeType, scopeId });
    assignmentCount += 1;

    if (role.scopeType === 'company') {
      await ensureMembership(db, userId, companyAId);
      membershipCount += 1;
    }
  }

  // ---- T-0601: users that exercise practice access ------------------------
  const engagementAId = await engagementIdOf(db, caFirmId, companyAId);
  const engagementBId = await engagementIdOf(db, caFirmId, companyBId);

  // Staff rows (assigned-only reach). E's row survives the client's revoke:
  // the revoke beats a staff row.
  const caStaffId = await userIdOf(db, 'ca-staff');
  const articleId = await userIdOf(db, 'article-intern');
  const caManagerId = await userIdOf(db, 'ca-manager');
  await ensureStaff(db, engagementAId, caFirmId, companyAId, caStaffId);
  await ensureStaff(db, engagementEId, caFirmId, companyEId, caStaffId);
  await ensureStaff(db, engagementAId, caFirmId, companyAId, articleId);
  await ensureStaff(db, engagementAId, caFirmId, companyAId, caManagerId);
  await ensureStaff(db, engagementBId, caFirmId, companyBId, caManagerId);

  const extras: { slug: string; name: string; grants: { roleSlug: string; scopeType: ScopeType; scopeId: string | null }[]; companies?: string[] }[] = [
    { slug: 'ca2-owner', name: 'CA Owner, Firm 2', grants: [{ roleSlug: 'ca-owner', scopeType: 'ca_firm', scopeId: caFirm2Id }] },
    { slug: 'partner2-admin', name: 'Partner Admin, Partner 2', grants: [{ roleSlug: 'partner-admin', scopeType: 'partner', scopeId: partner2Id }] },
    {
      slug: 'two-companies',
      name: 'Two Companies',
      grants: [
        { roleSlug: 'business-owner', scopeType: 'company', scopeId: companyAId },
        { roleSlug: 'auditor', scopeType: 'company', scopeId: companyBId },
      ],
      companies: [companyAId, companyBId],
    },
    {
      slug: 'practice-owner',
      name: 'Practice Owner',
      grants: [
        { roleSlug: 'partner-admin', scopeType: 'partner', scopeId: partnerId },
        { roleSlug: 'ca-owner', scopeType: 'ca_firm', scopeId: caFirmId },
      ],
    },
  ];
  for (const extra of extras) {
    const userId = await ensureDemoUser(db, extra.slug, extra.name);
    for (const grant of extra.grants) {
      const roleId = await roleIdOf(db, grant.roleSlug);
      await ensureAssignment(db, { userId, roleId, scopeType: grant.scopeType, scopeId: grant.scopeId });
      assignmentCount += 1;
    }
    for (const companyId of extra.companies ?? []) {
      await ensureMembership(db, userId, companyId);
      membershipCount += 1;
    }
  }

  // T-0702: two deactivated members, one per scope. They hold no assignment; the snapshot of
  // their former role is what reactivation restores. The firm one keeps a staff row on A (inert).
  const companyAExId = await ensureDemoUser(db, 'company-a-ex', 'Former Sales User');
  await ensureDeactivatedMembership(db, { table: 'company', scopeId: companyAId, userId: companyAExId, previousRoleId: await roleIdOf(db, 'sales-user') });
  const firmExId = await ensureDemoUser(db, 'firm-ex', 'Former CA Staff');
  await ensureDeactivatedMembership(db, { table: 'ca_firm', scopeId: caFirmId, userId: firmExId, previousRoleId: await roleIdOf(db, 'ca-staff') });
  await ensureStaff(db, engagementAId, caFirmId, companyAId, firmExId);

  // T-0802: demo books for company A, posted through the one posting path.
  await seedAccountingDemo(pool, companyAId, await userIdOf(db, 'accountant-manager'));
  // T-0803: 20 assigned statement rows, ready to post.
  await seedStatementPostingDemo(pool, companyAId, await userIdOf(db, 'accountant-manager'));
  // T-0804: parties settled to a ledger (Bank Charges, ATM Cash -> contra).
  await seedStatementSettleDemo(pool, companyAId, await userIdOf(db, 'accountant-manager'));

  return {
    partners: 2,
    caFirms: 2,
    companies: 6,
    users: SYSTEM_ROLES.length + extras.length,
    memberships: membershipCount,
    assignments: assignmentCount,
  };
}

export async function roleIdOf(db: SeedDb, slug: string): Promise<string> {
  const rows = await db.select({ id: roles.id }).from(roles).where(and(eq(roles.slug, slug), isNull(roles.partnerId))).limit(1);
  const id = rows[0]?.id;
  if (!id) throw new Error(`Role "${slug}" was not found — run the RBAC seed before the demo seed.`);
  return id;
}

export async function userIdOf(db: SeedDb, slug: string): Promise<string> {
  const rows = await db.select({ id: users.id }).from(users).where(eq(users.email, `demo-${slug}@${DEMO_EMAIL_DOMAIN}`)).limit(1);
  const id = rows[0]?.id;
  if (!id) throw new Error(`Demo user "${slug}" was not found.`);
  return id;
}

async function engagementIdOf(db: SeedDb, caFirmId: string, companyId: string): Promise<string> {
  const rows = await db
    .select({ id: caFirmClients.id })
    .from(caFirmClients)
    .where(and(eq(caFirmClients.caFirmId, caFirmId), eq(caFirmClients.companyId, companyId)))
    .limit(1);
  const id = rows[0]?.id;
  if (!id) throw new Error('Engagement was not found.');
  return id;
}

async function ensureStaff(db: SeedDb, engagementId: string, caFirmId: string, companyId: string, userId: string): Promise<void> {
  const existing = await db
    .select({ id: caFirmClientStaff.id })
    .from(caFirmClientStaff)
    .where(and(eq(caFirmClientStaff.engagementId, engagementId), eq(caFirmClientStaff.userId, userId)))
    .limit(1);
  if (existing[0]) return;
  await db.insert(caFirmClientStaff).values({ engagementId, caFirmId, companyId, userId });
}

function demoScopeIdFor(
  scopeType: ScopeType,
  ids: { partnerId: string; caFirmId: string; companyId: string },
): string | null {
  switch (scopeType) {
    case 'platform':
      return null;
    case 'partner':
      return ids.partnerId;
    case 'ca_firm':
      return ids.caFirmId;
    case 'company':
      return ids.companyId;
  }
}

async function ensurePartner(db: SeedDb, slug: string = DEMO_PARTNER_SLUG, name: string = DEMO_PARTNER_NAME): Promise<string> {
  const existing = await db.select({ id: partners.id }).from(partners).where(eq(partners.slug, slug)).limit(1);
  if (existing[0]) return existing[0].id;
  const [inserted] = await db.insert(partners).values({ name, slug }).returning({ id: partners.id });
  if (!inserted) throw new Error('Insert into partners returned no row.');
  return inserted.id;
}

async function ensureCaFirm(db: SeedDb, partnerId: string, name: string): Promise<string> {
  const existing = await db.select({ id: caFirms.id }).from(caFirms).where(eq(caFirms.name, name)).limit(1);
  if (existing[0]) return existing[0].id;
  const [inserted] = await db.insert(caFirms).values({ name, partnerId }).returning({ id: caFirms.id });
  if (!inserted) throw new Error('Insert into ca_firms returned no row.');
  return inserted.id;
}

async function ensureCompany(db: SeedDb, name: string, partnerId: string, caFirmId: string | null): Promise<string> {
  const existing = await db.select({ id: companies.id }).from(companies).where(eq(companies.name, name)).limit(1);
  if (existing[0]) return existing[0].id;
  const [inserted] = await db
    .insert(companies)
    .values({ name, partnerId, caFirmId, stateCode: '27' })
    .returning({ id: companies.id });
  if (!inserted) throw new Error('Insert into companies returned no row.');
  return inserted.id;
}

/** A 1x1 transparent PNG: a real, tiny file so the logo route has something to serve. */
const DEMO_LOGO_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

/** T-0704 — idempotent: fills Demo Company A's profile and logo only while the address is still empty. */
async function ensureCompleteProfile(db: SeedDb, companyId: string): Promise<void> {
  const [row] = await db.select({ addressLine1: companies.addressLine1 }).from(companies).where(eq(companies.id, companyId)).limit(1);
  if (!row || row.addressLine1 !== null) return;
  const sha256 = createHash('sha256').update(DEMO_LOGO_PNG).digest('hex');
  const key = `company-logos/${companyId}/${sha256}.png`;
  await writeStreamToStorage(key, Readable.from([DEMO_LOGO_PNG]));
  await db
    .update(companies)
    .set({
      legalName: 'Demo Company A Private Limited',
      gstin: '27AAAPA1234A1Z5',
      pan: 'AAAPA1234A',
      addressLine1: '12 Demo Street',
      addressLine2: 'Andheri East',
      city: 'Mumbai',
      stateCode: '27',
      pincode: '400069',
      phone: '+912212345678',
      email: 'accounts@demo-company-a.example',
      entityType: 'private_limited',
      logoFileKey: key,
      logoContentType: 'image/png',
      logoSha256: sha256,
      logoUpdatedAt: new Date(),
    })
    .where(eq(companies.id, companyId));
}

/** Idempotent; returns the engagement id. A seeded `revoked` row is the client's revoke (Company E). */
async function ensureCaFirmClient(
  db: SeedDb,
  caFirmId: string,
  companyId: string,
  partnerId: string,
  status: 'active' | 'revoked' = 'active',
): Promise<string> {
  const existing = await db
    .select({ id: caFirmClients.id, partnerId: caFirmClients.partnerId, status: caFirmClients.status })
    .from(caFirmClients)
    .where(and(eq(caFirmClients.caFirmId, caFirmId), eq(caFirmClients.companyId, companyId)))
    .limit(1);
  const row = existing[0];
  if (row) {
    // Self-heals an engagement seeded before the partner column existed (RLS needs it).
    if (row.partnerId !== partnerId) {
      await db.update(caFirmClients).set({ partnerId }).where(eq(caFirmClients.id, row.id));
    }
    if (row.status !== status) {
      // The revoke guard trigger (migration 0009) lets only the client or the
      // platform move `revoked` back to `active`; a re-seed is the platform.
      await db.transaction(async (tx) => {
        await tx.execute(sql`select set_config('app.scope_type', 'platform', true)`);
        await tx.update(caFirmClients).set({ status, statusChangedAt: new Date() }).where(eq(caFirmClients.id, row.id));
      });
    }
    return row.id;
  }
  const [inserted] = await db
    .insert(caFirmClients)
    .values({ caFirmId, companyId, partnerId, status, statusChangedAt: status === 'active' ? null : new Date() })
    .returning({ id: caFirmClients.id });
  if (!inserted) throw new Error('Insert into ca_firm_clients returned no row.');
  return inserted.id;
}

/**
 * Local-dev-only credential for every demo user (T-0204's concern, filled in
 * here rather than a real registration flow — see this file's top-of-file
 * note and docs/open-questions.md: there is no invite-token schema yet, so
 * there is nothing an HTTP "accept invite" endpoint could validate). Never
 * used outside `pnpm db:seed`, never logged, and every demo email is on the
 * fixed `demo.booksERP.test` domain, so this is not a credential that could
 * ever apply to a real account.
 */
const DEMO_PASSWORD = 'Demo@12345';

export async function ensureDemoUser(db: SeedDb, slug: string, name: string): Promise<string> {
  const email = `demo-${slug}@${DEMO_EMAIL_DOMAIN}`;
  const existing = await db.select({ id: users.id, passwordHash: users.passwordHash }).from(users).where(eq(users.email, email)).limit(1);
  if (existing[0]) {
    // Idempotent, and self-healing for a user seeded before this credential
    // existed: still no password set, but the row is already there.
    if (!existing[0].passwordHash) {
      await db
        .update(users)
        .set({ passwordHash: await hashPassword(DEMO_PASSWORD), status: 'active' })
        .where(eq(users.id, existing[0].id));
    }
    return existing[0].id;
  }
  const [inserted] = await db
    .insert(users)
    .values({ email, fullName: `${name} (Demo)`, passwordHash: await hashPassword(DEMO_PASSWORD), status: 'active' })
    .returning({ id: users.id });
  if (!inserted) throw new Error('Insert into users returned no row.');
  return inserted.id;
}

export async function ensureMembership(db: SeedDb, userId: string, companyId: string): Promise<void> {
  const existing = await db
    .select({ id: companyMemberships.id })
    .from(companyMemberships)
    .where(and(eq(companyMemberships.userId, userId), eq(companyMemberships.companyId, companyId)))
    .limit(1);
  if (existing[0]) return;
  await db.insert(companyMemberships).values({ userId, companyId });
}

async function ensureDeactivatedMembership(
  db: SeedDb,
  input: { table: 'company' | 'ca_firm'; scopeId: string; userId: string; previousRoleId: string },
): Promise<void> {
  const deactivation = { status: 'deactivated' as const, deactivatedAt: new Date(), previousRoleIds: [input.previousRoleId] };
  if (input.table === 'company') {
    const existing = await db
      .select({ id: companyMemberships.id })
      .from(companyMemberships)
      .where(and(eq(companyMemberships.userId, input.userId), eq(companyMemberships.companyId, input.scopeId)))
      .limit(1);
    if (existing[0]) return;
    await db.insert(companyMemberships).values({ userId: input.userId, companyId: input.scopeId, ...deactivation });
    return;
  }
  const existing = await db
    .select({ id: caFirmMemberships.id })
    .from(caFirmMemberships)
    .where(and(eq(caFirmMemberships.userId, input.userId), eq(caFirmMemberships.caFirmId, input.scopeId)))
    .limit(1);
  if (existing[0]) return;
  await db.insert(caFirmMemberships).values({ userId: input.userId, caFirmId: input.scopeId, ...deactivation });
}

export async function ensureAssignment(
  db: SeedDb,
  input: { userId: string; roleId: string; scopeType: ScopeType; scopeId: string | null },
): Promise<void> {
  const scopeCondition = input.scopeId === null ? isNull(userRoleAssignments.scopeId) : eq(userRoleAssignments.scopeId, input.scopeId);
  const existing = await db
    .select({ id: userRoleAssignments.id })
    .from(userRoleAssignments)
    .where(
      and(
        eq(userRoleAssignments.userId, input.userId),
        eq(userRoleAssignments.roleId, input.roleId),
        eq(userRoleAssignments.scopeType, input.scopeType),
        scopeCondition,
      ),
    )
    .limit(1);
  if (existing[0]) return;
  await db.insert(userRoleAssignments).values({
    userId: input.userId,
    roleId: input.roleId,
    scopeType: input.scopeType,
    scopeId: input.scopeId,
  });
}
