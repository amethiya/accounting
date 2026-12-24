import type {
  AccessEntry,
  AccessListQuery,
  CreateClientBody,
  Engagement,
  EngagementList,
  EngagementListQuery,
  FieldIssue,
  LinkClientBody,
  Paginated,
  SetStaffBody,
} from '@books/shared';
import type { PoolClient } from 'pg';

import * as engRepo from './tenancy.engagements.repository.js';
import * as repo from './tenancy.repository.js';
import { insertCompanyWithDefaults, parseSort, restoreVarsOf, toPaginated, withTemporaryScope, type Actor } from './tenancy.service.js';
import { setSessionVars } from './tenancy.session.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
import * as rbacService from '../rbac/rbac.service.js';

/**
 * T-0601 WP-B — engagements (a CA firm's work on a client company), their
 * per-client staff, and the client's own access screen.
 *
 * Who may do what (D8–D10), in one place:
 *  - firm routes (`/ca-firms/:firmId/...`) act as `ca_firm:firmId`, a partner
 *    that contains the firm, or platform. The acting scope comes from the
 *    request (`tenancy`), which tenancy.plugin derived from the caller's REAL
 *    assignments; `callerReachesScope` re-checks it here (never a client id);
 *  - a firm can never attach itself to an existing company (D9): it only
 *    creates new clients. Linking is partner / platform only;
 *  - `ended` (by the firm, partner, platform) can be re-linked by partner or
 *    platform; `revoked` (by the client) can only be restored by the client
 *    (a company session, `via` company or platform) — the DB trigger enforces
 *    this too;
 *  - the client-side access routes need `via` company or platform (D10), so
 *    firm A never learns about firm B.
 */

const ENGAGEMENT_SORT: Record<string, string> = { companyName: 'c.name', assignedAt: 'e.assigned_at', status: 'e.status' };
const ACCESS_SORT: Record<string, string> = { assignedAt: 'e.assigned_at', status: 'e.status', caFirmName: 'f.name' };

interface FirmActing {
  firm: repo.CaFirmRow;
  actingType: 'ca_firm' | 'partner' | 'platform';
}

/**
 * Resolves the acting scope of a firm route against `:firmId`. 403 when the
 * caller acts as a DIFFERENT ca_firm (`TENANCY_PATH_SCOPE_MISMATCH`); 404 for a
 * firm the caller cannot reach (a partner's other firms, a company session),
 * so a firm's existence is not disclosed.
 */
async function resolveFirmActing(client: PoolClient, userId: string, tenancy: TenancyContext, firmId: string): Promise<FirmActing> {
  if (tenancy.scopeType === 'company') {
    if (tenancy.companyId === null) throw new AppError('TENANCY_SCOPE_REQUIRED');
    throw new AppError('TENANCY_CA_FIRM_NOT_FOUND');
  }
  if (tenancy.scopeType === 'ca_firm' && tenancy.scopeId !== firmId) {
    throw new AppError('TENANCY_PATH_SCOPE_MISMATCH');
  }
  // Containment against the caller's real assignments, not the header alone.
  if (!(await rbacService.callerReachesScope(userId, tenancy.scopeType, tenancy.scopeId))) {
    throw new AppError('TENANCY_CA_FIRM_NOT_FOUND');
  }
  const firm = await repo.findCaFirmById(client, firmId);
  if (!firm) throw new AppError('TENANCY_CA_FIRM_NOT_FOUND');
  if (tenancy.scopeType === 'partner' && firm.partnerId !== tenancy.scopeId) {
    throw new AppError('TENANCY_CA_FIRM_NOT_FOUND');
  }
  return { firm, actingType: tenancy.scopeType };
}

/**
 * T-0702: the firm-route reach rule (`resolveFirmActing`) for the users module,
 * which owns the firm's members list and its role changes but must not
 * duplicate this containment. Returns the firm row.
 */
export async function resolveFirmReach(client: PoolClient, userId: string, tenancy: TenancyContext, firmId: string): Promise<repo.CaFirmRow> {
  return (await resolveFirmActing(client, userId, tenancy, firmId)).firm;
}

/** D3: the user's roles at exactly `ca_firm:F` include `company.create`. */
async function hasFirmWideReach(userId: string, firmId: string): Promise<boolean> {
  const keys = await rbacService.getEffectivePermissions(userId, 'ca_firm', firmId);
  return keys.includes('company.create');
}

/**
 * Writes an audit row for a company the request is not itself a session of.
 * `audit_log_append` admits a company-scoped row only for platform scope or
 * `company_id = app_current_company()`, so the company id is set for this one
 * insert and the request's real session restored straight after.
 */
async function auditForCompany(
  client: PoolClient,
  userId: string,
  tenancy: TenancyContext,
  companyId: string,
  event: {
    action: string;
    engagementId: string;
    summary?: Record<string, unknown>;
  },
  actor: Actor,
): Promise<void> {
  const base = restoreVarsOf(userId, tenancy);
  await setSessionVars(client, { ...base, companyId });
  try {
    await recordOn(
      client,
      {
        action: event.action,
        scopeType: tenancy.scopeType,
        scopeId: tenancy.scopeId,
        companyId,
        entityType: 'ca_firm_client',
        entityId: event.engagementId,
        ...(event.summary ? { summary: event.summary } : {}),
      },
      actor,
    );
  } finally {
    await setSessionVars(client, base);
  }
}

/**
 * T-0607 (D3 on the writes): a caller acting as `ca_firm` who is not firm-wide
 * (`company.create` at that firm) may only act on an engagement they are
 * assigned to. A permission such as `users.edit` is never enough to add
 * oneself to every client. Partner / platform callers are not narrowed here.
 */
async function requireEngagementVisible(
  userId: string,
  acting: FirmActing,
  engagement: Engagement,
): Promise<void> {
  if (acting.actingType !== 'ca_firm') return;
  if (await hasFirmWideReach(userId, acting.firm.id)) return;
  if (engagement.staff.some((s) => s.userId === userId)) return;
  throw new AppError('TENANCY_COMPANY_FORBIDDEN');
}

async function mustFindEngagement(
  client: PoolClient,
  engagementId: string,
  scope: { firmId?: string; companyId?: string },
): Promise<Engagement> {
  const found = await engRepo.findEngagement(client, engagementId, scope);
  if (!found) throw new AppError('TENANCY_ENGAGEMENT_NOT_FOUND');
  return found;
}

// ------------------------------------------------------------------ firm side

/** #6 `GET /ca-firms/:firmId/clients`. */
export async function listFirmClients(
  client: PoolClient,
  userId: string,
  tenancy: TenancyContext,
  firmId: string,
  query: EngagementListQuery,
): Promise<EngagementList> {
  const { firm, actingType } = await resolveFirmActing(client, userId, tenancy, firmId);
  const all = actingType !== 'ca_firm' || (await hasFirmWideReach(userId, firm.id));
  const sort = parseSort(query.sort, ENGAGEMENT_SORT, 'companyName');
  const { rows, total } = await engRepo.listEngagements(client, {
    firmId: firm.id,
    status: query.status,
    search: query.search,
    assignedToUserId: all ? undefined : userId,
    sortColumn: sort.column,
    sortDir: sort.dir,
    page: query.page,
    pageSize: query.pageSize,
  });
  return { ...toPaginated(rows, total, query.page, query.pageSize), visibility: all ? 'all' : 'assigned' };
}

/** #7 `POST /ca-firms/:firmId/clients`: new company, masters, active engagement, managing firm — one transaction. */
export async function createClient(
  client: PoolClient,
  userId: string,
  tenancy: TenancyContext,
  firmId: string,
  body: CreateClientBody,
  actor: Actor,
): Promise<Engagement> {
  const { firm } = await resolveFirmActing(client, userId, tenancy, firmId);
  if (!firm.partnerId) throw new AppError('TENANCY_CA_FIRM_NO_PARTNER');
  const vars = { scopeType: 'partner' as const, companyId: null, partnerId: firm.partnerId };

  // Same widening `createCompany` uses: `companies`' WITH CHECK admits a new
  // row only for platform or the owning partner, never for a ca_firm session.
  // Bounded by what `resolveFirmActing` just proved (the firm is the caller's
  // own, or inside their partner) and by the firm's own partner id.
  return withTemporaryScope(client, userId, tenancy, vars, async () => {
    const company = await insertCompanyWithDefaults(
      client,
      userId,
      vars,
      {
        name: body.name,
        partnerId: firm.partnerId,
        caFirmId: firm.id,
        ...(body.legalName !== undefined ? { legalName: body.legalName } : {}),
        ...(body.gstin !== undefined ? { gstin: body.gstin } : {}),
        ...(body.pan !== undefined ? { pan: body.pan } : {}),
        ...(body.stateCode !== undefined ? { stateCode: body.stateCode } : {}),
        ...(body.financialYearStartMonth !== undefined ? { financialYearStartMonth: body.financialYearStartMonth } : {}),
      },
      { scopeType: tenancy.scopeType, scopeId: tenancy.scopeId },
      actor,
    );
    // Still inside the widened session with `company_id = company.id`.
    const engagementId = await engRepo.insertEngagement(client, {
      firmId: firm.id,
      companyId: company.id,
      partnerId: firm.partnerId,
      createdBy: userId,
    });
    await recordOn(
      client,
      {
        action: AUDIT_ACTIONS.ENGAGEMENT_CREATED,
        scopeType: tenancy.scopeType,
        scopeId: tenancy.scopeId,
        companyId: company.id,
        entityType: 'ca_firm_client',
        entityId: engagementId,
        summary: { caFirmId: firm.id },
      },
      actor,
    );
    return mustFindEngagement(client, engagementId, { firmId: firm.id });
  });
}

/** #8 `POST /ca-firms/:firmId/clients/link`: partner / platform only (D9). */
export async function linkClient(
  client: PoolClient,
  userId: string,
  tenancy: TenancyContext,
  firmId: string,
  body: LinkClientBody,
  actor: Actor,
): Promise<{ engagement: Engagement; created: boolean }> {
  // D9: the first check, before any lookup — a firm or company session never links.
  if (tenancy.scopeType !== 'partner' && tenancy.scopeType !== 'platform') {
    throw new AppError('TENANCY_ENGAGEMENT_LINK_FORBIDDEN');
  }
  const { firm } = await resolveFirmActing(client, userId, tenancy, firmId);
  if (!firm.partnerId) throw new AppError('TENANCY_CA_FIRM_NO_PARTNER');

  // Hidden (another partner's) and missing companies read the same: nothing leaks.
  const company = await repo.findCompanyById(client, body.companyId);
  if (!company || company.partnerId !== firm.partnerId) throw new AppError('TENANCY_COMPANY_OTHER_PARTNER');

  const existing = await engRepo.findEngagementByPair(client, firm.id, company.id);
  if (existing?.status === 'active') throw new AppError('TENANCY_ENGAGEMENT_EXISTS');
  if (existing?.status === 'revoked') throw new AppError('TENANCY_ENGAGEMENT_REVOKED_BY_CLIENT');

  let engagementId: string;
  if (existing) {
    // `ended` by the firm / partner / platform: a partner or platform may re-link.
    await engRepo.setEngagementStatus(client, existing.id, 'active', userId);
    engagementId = existing.id;
  } else {
    engagementId = await engRepo.insertEngagement(client, {
      firmId: firm.id,
      companyId: company.id,
      partnerId: firm.partnerId,
      createdBy: userId,
    });
  }

  // Q-TEN-02: set the managing firm when none is set, or when asked.
  if (company.caFirmId === null || body.makeManagingFirm) {
    await setManagingFirmWidened(client, userId, tenancy, company.id, firm.id);
  }

  await auditForCompany(client, userId, tenancy, company.id, {
    action: AUDIT_ACTIONS.ENGAGEMENT_LINKED,
    engagementId,
    summary: { caFirmId: firm.id, reactivated: existing !== null },
  }, actor);

  return { engagement: await mustFindEngagement(client, engagementId, { firmId: firm.id }), created: existing === null };
}

/** `companies` can be written by platform / the owning partner session, never a ca_firm one. */
async function setManagingFirmWidened(
  client: PoolClient,
  userId: string,
  tenancy: TenancyContext,
  companyId: string,
  firmId: string | null,
  onlyIfFirm?: string,
): Promise<void> {
  await withTemporaryScope(client, userId, tenancy, { scopeType: 'platform', companyId: null, partnerId: null }, async () => {
    if (onlyIfFirm) await engRepo.clearManagingFirmIf(client, companyId, onlyIfFirm);
    else await engRepo.setManagingFirm(client, companyId, firmId);
  });
}

/** #9 `POST /ca-firms/:firmId/clients/:engagementId/end`. */
export async function endEngagement(
  client: PoolClient,
  userId: string,
  tenancy: TenancyContext,
  firmId: string,
  engagementId: string,
  actor: Actor,
): Promise<Engagement> {
  const acting = await resolveFirmActing(client, userId, tenancy, firmId);
  const { firm } = acting;
  const found = await mustFindEngagement(client, engagementId, { firmId: firm.id });
  await requireEngagementVisible(userId, acting, found);
  if (found.status !== 'active') throw new AppError('TENANCY_ENGAGEMENT_NOT_ACTIVE');

  if (!(await engRepo.setEngagementStatus(client, found.id, 'ended', userId))) {
    throw new AppError('TENANCY_ENGAGEMENT_NOT_FOUND');
  }
  await setManagingFirmWidened(client, userId, tenancy, found.companyId, null, firm.id);
  await auditForCompany(client, userId, tenancy, found.companyId, {
    action: AUDIT_ACTIONS.ENGAGEMENT_ENDED,
    engagementId: found.id,
    summary: { caFirmId: firm.id },
  }, actor);
  return mustFindEngagement(client, found.id, { firmId: firm.id });
}

/** #11 `PUT /ca-firms/:firmId/clients/:engagementId/staff`: replaces the whole set, all or nothing. */
export async function setEngagementStaff(
  client: PoolClient,
  userId: string,
  tenancy: TenancyContext,
  firmId: string,
  engagementId: string,
  body: SetStaffBody,
  actor: Actor,
): Promise<Engagement> {
  const acting = await resolveFirmActing(client, userId, tenancy, firmId);
  const { firm } = acting;
  const found = await mustFindEngagement(client, engagementId, { firmId: firm.id });
  await requireEngagementVisible(userId, acting, found);
  if (found.status !== 'active') throw new AppError('TENANCY_ENGAGEMENT_NOT_ACTIVE');

  // Validate everything before writing anything: nothing is written on a 422.
  const members = await engRepo.firmMemberUserIds(client, firm.id, body.userIds);
  const issues: Record<string, FieldIssue[]> = {};
  body.userIds.forEach((id, index) => {
    if (!members.has(id)) issues[`userIds.${index}`] = [{ code: 'NOT_FOUND' }];
  });
  if (Object.keys(issues).length > 0) {
    throw new AppError('TENANCY_STAFF_NOT_FIRM_MEMBER', undefined, { fieldIssues: issues });
  }

  const before = new Set(found.staff.map((s) => s.userId));
  const after = new Set(body.userIds);
  await engRepo.replaceStaff(client, found, body.userIds, userId);
  await auditForCompany(client, userId, tenancy, found.companyId, {
    action: AUDIT_ACTIONS.ENGAGEMENT_STAFF_CHANGED,
    engagementId: found.id,
    summary: {
      caFirmId: firm.id,
      added: body.userIds.filter((id) => !before.has(id)),
      removed: [...before].filter((id) => !after.has(id)),
    },
  }, actor);
  return mustFindEngagement(client, found.id, { firmId: firm.id });
}

// ---------------------------------------------------------------- client side

/**
 * D10: the access routes need `via = company` (or platform) and a path id that
 * equals the admitted company. A practice user admitted through their firm
 * gets `TENANCY_ACCESS_CLIENT_ONLY`.
 */
function requireClientSide(tenancy: TenancyContext, companyId: string): void {
  if (tenancy.companyId !== companyId) throw new AppError('TENANCY_PATH_COMPANY_MISMATCH');
  const via = tenancy.via;
  if (!via || (via.scopeType !== 'company' && via.scopeType !== 'platform')) {
    throw new AppError('TENANCY_ACCESS_CLIENT_ONLY');
  }
}

/** #12 `GET /companies/:id/access`. */
export async function listAccess(
  client: PoolClient,
  tenancy: TenancyContext,
  companyId: string,
  query: AccessListQuery,
): Promise<Paginated<AccessEntry>> {
  requireClientSide(tenancy, companyId);
  const sort = parseSort(query.sort, ACCESS_SORT, 'assignedAt');
  const { rows, total } = await engRepo.listAccessEntries(client, {
    companyId,
    status: query.status,
    search: query.search,
    sortColumn: sort.column,
    sortDir: sort.dir,
    page: query.page,
    pageSize: query.pageSize,
  });
  return toPaginated(rows, total, query.page, query.pageSize);
}

async function mustFindAccess(client: PoolClient, companyId: string, engagementId: string): Promise<AccessEntry> {
  const found = await engRepo.findAccessEntry(client, engagementId, { companyId });
  if (!found) throw new AppError('TENANCY_ENGAGEMENT_NOT_FOUND');
  return found;
}

/** #13 `POST /companies/:id/access/:engagementId/revoke`: takes effect on the next request (no cache). */
export async function revokeAccess(
  client: PoolClient,
  userId: string,
  tenancy: TenancyContext,
  companyId: string,
  engagementId: string,
  actor: Actor,
): Promise<AccessEntry> {
  requireClientSide(tenancy, companyId);
  const found = await mustFindAccess(client, companyId, engagementId);
  if (found.status !== 'active') throw new AppError('TENANCY_ENGAGEMENT_NOT_ACTIVE');

  await engRepo.setEngagementStatus(client, found.engagementId, 'revoked', userId);
  // A company session may write its own company row (companies RLS: id = app_current_company()).
  await engRepo.clearManagingFirmIf(client, companyId, found.caFirmId);
  await recordOn(
    client,
    {
      action: AUDIT_ACTIONS.ENGAGEMENT_REVOKED,
      scopeType: 'company',
      scopeId: companyId,
      companyId,
      entityType: 'ca_firm_client',
      entityId: found.engagementId,
      summary: { caFirmId: found.caFirmId },
    },
    actor,
  );
  return mustFindAccess(client, companyId, engagementId);
}

/** #14 `POST /companies/:id/access/:engagementId/restore`: only a client-revoked engagement. */
export async function restoreAccess(
  client: PoolClient,
  userId: string,
  tenancy: TenancyContext,
  companyId: string,
  engagementId: string,
  actor: Actor,
): Promise<AccessEntry> {
  requireClientSide(tenancy, companyId);
  const found = await mustFindAccess(client, companyId, engagementId);
  if (found.status !== 'revoked') throw new AppError('TENANCY_ENGAGEMENT_NOT_REVOKED');

  await engRepo.setEngagementStatus(client, found.engagementId, 'active', userId);
  // T-0607: a revoke clears the managing firm; a restore puts it back when the
  // company has none (never displaces another firm). Own-company write, like revoke.
  await engRepo.setManagingFirmIfNone(client, companyId, found.caFirmId);
  await recordOn(
    client,
    {
      action: AUDIT_ACTIONS.ENGAGEMENT_RESTORED,
      scopeType: 'company',
      scopeId: companyId,
      companyId,
      entityType: 'ca_firm_client',
      entityId: found.engagementId,
      summary: { caFirmId: found.caFirmId },
    },
    actor,
  );
  return mustFindAccess(client, companyId, engagementId);
}
