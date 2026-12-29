import { type CompanyWithVia, type DiscoverCompaniesQuery, type DiscoveredCompany, type ListQuery, type MyScopeEntry, type Paginated } from '@books/shared';
import type { PoolClient } from 'pg';

import { filterReachable, hasFirmWideReach as firmWideReach, listCompanyPeople, listFirmPeople as firmPeople, listReachableCompanies, nameOfVia, resolveCompanyAdmission, type FirmPerson, type RestoreVars } from './tenancy.admission.js';
import { listClientProfiles } from './tenancy.engagements.repository.js';
import { withCompanyDbErrors } from './tenancy.errors.js';
import * as repo from './tenancy.repository.js';
import { setSessionVars } from './tenancy.session.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { permissionScopeOf, type AdmissionVia, type TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
// `auditWriter.record()` (the concrete writer, not `recordOn`) opens its OWN
// pooled connection — a different transaction from the request's own
// `client` — and sets platform scope for the write (audit.service.ts,
// B10-fixed to be transaction-local), the same way rbac.service.ts and
// auth's audit writes already do via the injected-writer indirection.
//
// That separateness is exactly why it must never be used for an entity the
// SAME request inserted moments earlier and has not committed yet: the
// other connection cannot see an uncommitted row, and `audit_log`'s FK to
// e.g. `companies` rejects the insert outright (T-0210 — this was
// `createCompany`'s bug below, a P0 regression: `POST /companies` 500ing on
// every call). `auditWriter.record()` is still correct, and still used
// below, for `switchCompany`/`updateCompany` — both reference a company
// that already existed (and was already committed) before this request
// began, so there is no uncommitted-row problem, only the ordinary
// cross-scope RLS problem `auditWriter.record()` exists to solve (a
// partner-scope caller's own restored session cannot satisfy
// `audit_log_append`'s RLS check for a company outside its narrow scope,
// only `app_is_platform_scope()` can).
//
// `recordOn` (request-transaction-bound) is used below for createCompany
// (T-0210) and for T-0209's partner/CA-firm/membership mutations — in every
// one of those cases the audit write runs while the connection's session
// vars still satisfy `audit_log_append`'s RLS check directly (`companyId:
// null` for partners/CA-firms, the request's own already-scoped company for
// memberships, or — createCompany — the same widened scope the insert used,
// with `companyId` additionally set to the row that insert just produced),
// so there is no cross-scope mismatch left for `auditWriter.record()` to
// paper over, and the transaction-bound writer is strictly better: it can
// see rows the request itself inserted but has not committed yet.
import * as accountingService from '../accounting/accounting.service.js';
import { auditWriter, recordOn } from '../audit/audit.service.js';
import * as inventoryProvisioning from '../inventory/inventory.provisioning.js';
// T-0301 — cross-module call through masters' public service (HANDOFF
// §3.1/§9.12: `tenancy.service.ts` must NOT import `masters.repository.ts`).
// `provisionCompanyDefaults` MUST run inside the `withTemporaryScope(...)`
// block below, after `setSessionVars(..., companyId: company.id, ...)` — see
// that function's own doc comment for why running it outside reproduces the
// exact T-0210 audit-FK shape (the restored session's `app.company_id` is
// `null`, and every provisioning insert fails the `WITH CHECK`).
import * as mastersService from '../masters/masters.service.js';
import * as rbacService from '../rbac/rbac.service.js';
import * as settingsProvisioning from '../settings/settings.provisioning.js';
import { assertCanAddCompany, assertCanReactivateCompany } from '../subscriptions/subscriptions.entitlements.js';

/**
 * Who performed a mutating tenancy call, for the audit entry (B6, T-0205).
 * Plain-optional fields, mirroring rbac.service.ts's `Actor` — this module
 * defines its own rather than importing that one, so it does not depend on
 * rbac's internals (HANDOFF §3.1/§9.12: cross-module calls go through a
 * public service interface, not a shared internal type).
 */
export interface Actor {
  userId?: string;
  ip?: string;
  requestId?: string;
}

/**
 * Runs `fn` with the connection's RLS session variables temporarily widened,
 * then restores them to the request's real `currentTenancy` afterwards —
 * always, even if `fn` throws.
 *
 * Used only for the handful of operations that are legitimately broader than
 * "the caller's one active company" (listing every company a user belongs
 * to, or creating a company/partner/CA firm as a platform or partner
 * admin). Every use below is self-limited by a `WHERE` clause bound to a
 * value already proven safe — the caller's own user id, or an id list
 * derived one line earlier from the unprotected `user_role_assignments`
 * table — never from unvalidated request input, so the widened scope can
 * only ever surface rows that caller was already entitled to.
 */
export async function withTemporaryScope<T>(
  client: PoolClient,
  userId: string,
  currentTenancy: TenancyContext,
  vars: { scopeType: TenancyContext['scopeType']; companyId: string | null; partnerId: string | null; caFirmId?: string | null },
  fn: () => Promise<T>,
): Promise<T> {
  // `caFirmId` defaults to null: createCompany/updateCompany never widen INTO
  // ca_firm scope. The engagement operations pass it explicitly (T-0601).
  await setSessionVars(client, { userId, ...vars, caFirmId: vars.caFirmId ?? null });
  let result: T;
  try {
    result = await fn();
  } catch (err) {
    // A database error inside `fn` aborts the transaction, so the restore below
    // fails with 25P02 and would mask the real error (e.g. T-0704's BKA06 ->
    // ACCOUNTING_FY_START_LOCKED). An aborted transaction can only roll back,
    // which discards the widened `is_local` variables anyway, so a failed
    // restore here is safe to ignore; the original error is what the caller needs.
    await setSessionVars(client, restoreVarsOf(userId, currentTenancy)).catch(() => undefined);
    throw err;
  }
  // T-0601: restores `caFirmId` too. It used to restore `null`, which is
  // wrong once a ca_firm acting scope can write (create clients, end
  // engagements): the request's own session must come back unchanged.
  await setSessionVars(client, restoreVarsOf(userId, currentTenancy));
  return result;
}

/** The request's real session variables, for restoring after a widened read or write. */
export function restoreVarsOf(userId: string, tenancy: TenancyContext): RestoreVars {
  const neutral = tenancy.scopeType === 'company' && tenancy.companyId === null;
  return {
    userId,
    scopeType: neutral ? null : tenancy.scopeType,
    companyId: tenancy.companyId,
    partnerId: tenancy.partnerId,
    caFirmId: tenancy.caFirmId,
  };
}

function companyForbidden(): AppError {
  return new AppError('TENANCY_COMPANY_FORBIDDEN');
}

export function toPaginated<T>(rows: T[], total: number, page: number, pageSize: number): Paginated<T> {
  return { data: rows, page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

/**
 * Validates `sort` (`field:asc|desc`, already regex-checked by the shared
 * `listQuery` schema) against a whitelist and maps the camelCase field name
 * to its snake_case column — the only string ever interpolated into an
 * `ORDER BY` clause, and only after this check passes (T-0209 AC 8: an
 * unlisted field is `400 VALIDATION_FAILED`, not silently ignored).
 */
export function parseSort(
  sort: string | undefined,
  allowed: Record<string, string>,
  defaultField: string,
): { column: string; dir: 'asc' | 'desc' } {
  if (!sort) {
    return { column: allowed[defaultField]!, dir: 'asc' };
  }
  const [field, dir] = sort.split(':');
  const column = field ? allowed[field] : undefined;
  if (!column || (dir !== 'asc' && dir !== 'desc')) {
    throw new AppError(
      'REQUEST_SORT_FIELD_INVALID',
      { field: sort, allowed: Object.keys(allowed).join(', ') },
      { fieldIssues: { sort: [{ code: 'OPTION_INVALID' }] } },
    );
  }
  return { column, dir };
}

const PARTNER_SORT_COLUMNS: Record<string, string> = { name: 'name', slug: 'slug', status: 'status', createdAt: 'created_at' };
const CA_FIRM_SORT_COLUMNS: Record<string, string> = { name: 'name', status: 'status', createdAt: 'created_at' };

// ---------------------------------------------------------------- companies

const DISCOVERY_SORT_COLUMNS: Record<string, string> = { name: 'name', createdAt: 'created_at' };

/**
 * `GET /companies` (#24): every company the caller is admitted to, once,
 * paginated and searchable, through the winning assignment (D2). It works
 * with no scope selected, so a user with two companies or 800 clients is
 * never stuck. A row is included only when its own `via` set holds
 * `company.view` (D7: the plugin only proved the key is held somewhere).
 */
export async function discoverCompanies(
  client: PoolClient,
  userId: string,
  currentTenancy: TenancyContext,
  query: DiscoverCompaniesQuery,
): Promise<Paginated<DiscoveredCompany>> {
  const { column, dir } = parseSort(query.sort, DISCOVERY_SORT_COLUMNS, 'name');
  const scopes = await rbacService.listMyScopes(userId);
  const allowedVia: AdmissionVia[] = [];
  for (const scope of scopes) {
    const keys = await rbacService.getEffectivePermissions(userId, scope.scopeType, scope.scopeId);
    if (keys.includes('company.view')) allowedVia.push(scope);
  }
  const { rows, total } = await listReachableCompanies(
    client,
    userId,
    {
      page: query.page,
      pageSize: query.pageSize,
      search: query.search,
      sortColumn: column as 'name' | 'created_at',
      sortDir: dir,
      viaType: query.via,
    },
    allowedVia,
    restoreVarsOf(userId, currentTenancy),
  );
  return toPaginated(rows, total, query.page, query.pageSize);
}

/**
 * Admits the caller to `companyId`, requires `company.view` in the admitting
 * assignment's OWN set (AC 9), and loads the company. The active company
 * (header = path) reuses the request's `via`; any other company goes through
 * admission and a temporary platform read (D11). A header naming a different
 * company wins: a path id never silently reads another company (T-0205 AC 1/4).
 */
async function loadAdmittedCompany(
  client: PoolClient,
  userId: string,
  currentTenancy: TenancyContext,
  companyId: string,
): Promise<{ company: repo.CompanyRow; via: AdmissionVia & { name: string } }> {
  if (currentTenancy.companyId && currentTenancy.companyId !== companyId) {
    throw new AppError('TENANCY_PATH_COMPANY_MISMATCH');
  }
  const restore = restoreVarsOf(userId, currentTenancy);
  let via: AdmissionVia;
  if (currentTenancy.companyId === companyId && currentTenancy.via) {
    via = currentTenancy.via;
  } else {
    const admission = await resolveCompanyAdmission(client, userId, companyId, restore);
    if (!admission) throw companyForbidden();
    via = admission.via;
  }
  const viaKeys = await rbacService.getEffectivePermissions(userId, via.scopeType, via.scopeId);
  if (!viaKeys.includes('company.view')) throw companyForbidden();

  const company =
    currentTenancy.companyId === companyId
      ? await repo.findCompanyById(client, companyId)
      : await withTemporaryScope(client, userId, currentTenancy, { scopeType: 'platform', companyId: null, partnerId: null }, () =>
          repo.findCompanyById(client, companyId),
        );
  if (!company) throw companyForbidden();
  return { company, via: { ...via, name: await nameOfVia(client, via, restore) } };
}

/**
 * T-5303: runs `fn` inside another company the caller may open, for a read over several companies. Admission is the same
 * one every request goes through, and the admitting assignment itself must hold every key in `keys`. Null when it does
 * not. The request's own scope is restored afterwards.
 */
export async function readInCompany<T>(
  client: PoolClient,
  userId: string,
  currentTenancy: TenancyContext,
  companyId: string,
  keys: readonly string[],
  fn: (company: { id: string; name: string }) => Promise<T>,
): Promise<T | null> {
  const admission = await resolveCompanyAdmission(client, userId, companyId, restoreVarsOf(userId, currentTenancy));
  if (!admission) return null;
  const held: readonly string[] = await rbacService.getEffectivePermissions(userId, admission.via.scopeType, admission.via.scopeId);
  if (!keys.every((key) => held.includes(key))) return null;
  return withTemporaryScope(client, userId, currentTenancy, { scopeType: 'company', companyId, partnerId: null }, async () => {
    const company = await repo.findCompanyById(client, companyId);
    return company ? fn({ id: company.id, name: company.name }) : null;
  });
}

/** `GET /companies/:id`. */
export async function getCompanyWithVia(
  client: PoolClient,
  userId: string,
  currentTenancy: TenancyContext,
  companyId: string,
): Promise<CompanyWithVia> {
  const { company, via } = await loadAdmittedCompany(client, userId, currentTenancy, companyId);
  return { ...company, via };
}

/**
 * T-1302: the company's tax identity, for a module that issues tax documents. The caller is already
 * admitted to `companyId` (its session carries it); RLS scopes the read, nothing is taken from a client.
 */
export async function getCompanyTaxProfile(client: PoolClient, companyId: string): Promise<{ gstin: string | null; stateCode: string | null; name: string }> {
  const company = await repo.findCompanyById(client, companyId);
  if (!company) throw companyForbidden();
  return { gstin: company.gstin, stateCode: company.stateCode, name: company.name };
}

/** T-6706: the caller's own company's address, as a start for the place goods leave from. */
export async function getCompanyAddress(client: PoolClient, companyId: string): Promise<{ address: string; place: string; pincode: string; stateCode: string }> {
  const company = await repo.findCompanyById(client, companyId);
  if (!company) throw companyForbidden();
  return { address: [company.addressLine1, company.addressLine2].filter(Boolean).join(', '), place: company.city ?? '', pincode: company.pincode ?? '', stateCode: company.stateCode ?? '' };
}

/** T-7102: the caller's own company as the seller on an e-invoice. */
export async function getCompanyAsSeller(client: PoolClient, companyId: string) {
  const company = await repo.findCompanyById(client, companyId);
  if (!company) throw companyForbidden();
  const { gstin, stateCode, name, legalName, city, pincode, addressLine1, addressLine2 } = company;
  return { gstin, stateCode, name, legalName: legalName ?? name, address: [addressLine1, addressLine2].filter(Boolean).join(', '), city: city ?? '', pincode: pincode ?? '' };
}

/** T-4901: name, PAN and address of the caller's own company, for the tax deduction working paper. The PAN falls back to the GSTIN's. */
export async function getCompanyDeductorProfile(client: PoolClient, companyId: string): Promise<{ name: string; pan: string | null; address: string }> {
  const company = await repo.findCompanyById(client, companyId);
  if (!company) throw companyForbidden();
  return {
    name: company.name,
    pan: company.pan ?? company.gstin?.slice(2, 12) ?? null,
    address: [company.addressLine1, company.addressLine2, company.city, company.pincode].filter(Boolean).join(', '),
  };
}

/**
 * T-4701 D6: company names for a set of ids, in one read, for the audit viewer's platform view. RLS scopes the
 * read (platform scope sees every company, anyone else only their own); an id that does not resolve is absent.
 */
export async function getCompanyNames(client: PoolClient, ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const { rows } = await client.query<{ id: string; name: string }>('SELECT id, name FROM companies WHERE id = ANY($1::uuid[])', [unique]);
  return new Map(rows.map((r) => [r.id, r.name]));
}

/**
 * T-1307: the partner a company belongs to (null when it has none), so a document is styled from that
 * partner's brand. The caller is already admitted to `companyId`; RLS scopes the read.
 */
export async function getCompanyPartnerId(client: PoolClient, companyId: string): Promise<string | null> {
  const company = await repo.findCompanyById(client, companyId);
  if (!company) throw companyForbidden();
  return company.partnerId;
}

/** T-2302: the active partner behind a sub-domain label, or null (unknown, suspended or closed: indistinguishable). */
export async function findActivePartnerIdBySlug(client: PoolClient, slug: string): Promise<string | null> {
  return repo.findActivePartnerIdBySlug(client, slug);
}

/** T-2302: the partner a CA firm belongs to (null when none or not visible), so server output uses that partner's brand. */
export async function getCaFirmPartnerId(client: PoolClient, caFirmId: string): Promise<string | null> {
  const firm = await repo.findCaFirmById(client, caFirmId);
  return firm?.partnerId ?? null;
}

/**
 * T-1306: for a background job (no request, no `X-Company-Id`). Applies the company RLS session for
 * `companyId` acting as `userId`, then resolves that user's admission with the SAME logic the tenancy
 * plugin uses (`resolveCompanyAdmission`). `tenancy.via` is null when the user is no longer admitted:
 * the caller must then treat the user as having no access. Nothing is taken from a client.
 */
export async function openJobCompanySession(client: PoolClient, userId: string, companyId: string): Promise<TenancyContext> {
  await setSessionVars(client, { userId, scopeType: 'company', companyId, partnerId: null, caFirmId: null });
  const company = await repo.findCompanyById(client, companyId);
  if (!company) throw companyForbidden();
  const restore: RestoreVars = { userId, scopeType: 'company', companyId, partnerId: company.partnerId, caFirmId: null };
  await setSessionVars(client, restore);
  const admission = await resolveCompanyAdmission(client, userId, companyId, restore);
  return { scopeType: 'company', scopeId: companyId, companyId, partnerId: company.partnerId, caFirmId: null, via: admission?.via ?? null };
}

/** T-2602: for a background job acting inside one CA firm (no request, no user). The caller's transaction ends it. */
export async function openJobFirmSession(client: PoolClient, firmId: string): Promise<void> {
  await setSessionVars(client, { userId: null, scopeType: 'ca_firm', companyId: null, partnerId: null, caFirmId: firmId });
}

/** T-1306: a platform-scope read for a background job's scan (ids only). The caller's transaction ends it. */
export async function openJobPlatformSession(client: PoolClient): Promise<void> {
  await setSessionVars(client, { userId: null, scopeType: 'platform', companyId: null, partnerId: null, caFirmId: null });
}

/** T-2601: who works on a company's books (alert recipients), and which companies and firms a user can still open. */
export { filterReachable, listClientProfiles, listCompanyPeople };
export type { CompanyPerson } from './tenancy.admission.js';

/** T-2601: ids of every active company, for a background scan under `openJobPlatformSession`. */
export async function listActiveCompanyIds(client: PoolClient): Promise<string[]> {
  return repo.listActiveCompanyIds(client);
}

/** Internal reads (e.g. the statement export header): the company only. */
export async function getCompany(
  client: PoolClient,
  userId: string,
  currentTenancy: TenancyContext,
  companyId: string,
): Promise<repo.CompanyRow> {
  return (await loadAdmittedCompany(client, userId, currentTenancy, companyId)).company;
}

/**
 * Confirms the caller may act as this company (the same admission
 * `tenancy.plugin.ts` applies to `X-Company-Id`) and audits the switch with
 * the admitting `via`. Does not mutate any server-side "current company":
 * the client starts sending `X-Company-Id: <this id>` from here on.
 */
export async function switchCompany(
  client: PoolClient,
  userId: string,
  currentTenancy: TenancyContext,
  companyId: string,
  actor: Actor = {},
): Promise<CompanyWithVia> {
  const { company, via } = await loadAdmittedCompany(client, userId, currentTenancy, companyId);

  await auditWriter.record(
    {
      action: AUDIT_ACTIONS.COMPANY_SWITCHED,
      scopeType: 'company',
      scopeId: companyId,
      companyId,
      entityType: 'company',
      entityId: companyId,
      summary: { via: { scopeType: via.scopeType, scopeId: via.scopeId } },
    },
    actor,
  );

  return { ...company, via };
}

/**
 * The company-insert + audit + masters-provisioning block, shared by
 * `createCompany` and the CA-firm "create client" route (T-0601). MUST be
 * called inside `withTemporaryScope(...)` with a widened `vars` (platform or
 * partner): `companies`' WITH CHECK only admits those for a row that does not
 * exist yet. After the insert, the session gets `companyId = company.id`
 * (same `vars`), so the audit write and every provisioning insert satisfy
 * their company-scoped WITH CHECKs (T-0210, T-0301). Returns the company; the
 * caller's `withTemporaryScope` restores the request's real session.
 */
export async function insertCompanyWithDefaults(
  client: PoolClient,
  userId: string,
  vars: { scopeType: TenancyContext['scopeType']; companyId: null; partnerId: string | null },
  input: repo.CreateCompanyInput,
  audit: { scopeType: TenancyContext['scopeType']; scopeId: string | null },
  actor: Actor,
): Promise<repo.CompanyRow> {
  await assertCanAddCompany(client, input.partnerId ?? null);
  const company = await repo.insertCompany(client, input);
  await setSessionVars(client, { userId, ...vars, companyId: company.id, caFirmId: null });
  await recordOn(
    client,
    {
      action: AUDIT_ACTIONS.COMPANY_CREATED,
      scopeType: audit.scopeType,
      scopeId: audit.scopeId,
      companyId: company.id,
      entityType: 'company',
      entityId: company.id,
      summary: { name: company.name, partnerId: company.partnerId },
    },
    actor,
  );
  // T-0301: must stay inside the same widened session, after `company.id` is
  // in `app.company_id` — see `provisionCompanyDefaults`'s doc comment.
  await mastersService.provisionCompanyDefaults(client, company.id, actor);
  // T-0801: the books' settings row (books start date). Accounting imports Masters, never tenancy.
  await accountingService.provisionCompanyDefaults(client, company.id, actor.userId ? { userId: actor.userId, ...(actor.ip ? { ip: actor.ip } : {}), ...(actor.requestId ? { requestId: actor.requestId } : {}) } : null);
  // T-1201: the company's default godown.
  await inventoryProvisioning.provisionCompanyDefaults(client, company.id, actor.userId ?? null);
  // T-0901: the settings row (after Masters, which seeds the Round Off ledger it points at).
  await settingsProvisioning.provisionCompanyDefaults(client, company.id);
  return company;
}

/**
 * T-0607: the scope that decides which admin powers a company create / update
 * may use. It comes from the request's ACTING scope (`permissionScopeOf`: the
 * admitting assignment for a company request, else the acting scope), never
 * from "the highest role this user happens to hold" - so a user acting as
 * `ca_firm` (or inside a client company they were admitted to through a firm)
 * gets no partner or platform powers. The neutral session (no scope chosen
 * yet) falls back to `myAdminScope`, as before. Every outcome is re-checked
 * with `callerReachesScope` against the caller's real assignments.
 * Returns null when the acting scope carries no company-admin power.
 */
async function actingAdminScope(
  client: PoolClient,
  userId: string,
  tenancy: TenancyContext,
): Promise<{ scopeType: 'platform' } | { scopeType: 'partner'; partnerId: string } | null> {
  const neutral = tenancy.scopeType === 'company' && tenancy.companyId === null && tenancy.via === null;
  let scope: { scopeType: 'platform' } | { scopeType: 'partner'; partnerId: string } | null;
  if (neutral) {
    scope = await repo.myAdminScope(client, userId);
  } else {
    const acting = permissionScopeOf(tenancy);
    if (acting.scopeType === 'platform') scope = { scopeType: 'platform' };
    else if (acting.scopeType === 'partner' && acting.scopeId) scope = { scopeType: 'partner', partnerId: acting.scopeId };
    else scope = null;
  }
  if (!scope) return null;
  const reachable = await rbacService.callerReachesScope(userId, scope.scopeType, scope.scopeType === 'partner' ? scope.partnerId : null);
  return reachable ? scope : null;
}

/**
 * Only a platform-scope or partner-scope role assignment may mint a new
 * company (the forced RLS `WITH CHECK` on `companies` requires
 * `app_is_platform_scope()` or a matching `partner_id`, which a plain
 * company-scope caller can never satisfy for a row that doesn't exist yet —
 * see migration 0001).
 */
export async function createCompany(
  client: PoolClient,
  userId: string,
  currentTenancy: TenancyContext,
  input: repo.CreateCompanyInput,
  actor: Actor = {},
): Promise<repo.CompanyRow> {
  // T-0607: a managing firm comes only from an engagement (link route, or a
  // firm creating its own client) - never from this body. Nothing is written.
  if (input.caFirmId !== undefined) throw new AppError('TENANCY_MANAGING_FIRM_NOT_ENGAGED');
  const adminScope = await actingAdminScope(client, userId, currentTenancy);
  if (!adminScope) throw new AppError('TENANCY_COMPANY_CREATE_FORBIDDEN');
  if (adminScope.scopeType === 'partner' && input.partnerId && input.partnerId !== adminScope.partnerId) {
    throw new AppError('TENANCY_COMPANY_OTHER_PARTNER');
  }
  const partnerId = adminScope.scopeType === 'partner' ? adminScope.partnerId : (input.partnerId ?? null);
  const vars =
    adminScope.scopeType === 'platform'
      ? { scopeType: 'platform' as const, companyId: null, partnerId: null }
      : { scopeType: 'partner' as const, companyId: null, partnerId: adminScope.partnerId };
  // T-0210 fix: the insert and its audit entry now both run on `client` —
  // the request's own transaction, committed in `onSend` (tenancy.plugin.ts, T-0604)
  // — instead of the insert landing here and the audit write going out on
  // `auditWriter.record()`'s own separate pooled connection. That separate
  // connection could never see the just-inserted, not-yet-committed company
  // row, so `audit_log`'s FK to `companies` rejected the insert every time
  // (P0 regression, `POST /companies` 500ing unconditionally).
  //
  // `recordOn` (transaction-bound, like T-0209's partner/CA-firm/membership
  // mutations) replaces `auditWriter.record()` here, but a bare `recordOn`
  // right after `withTemporaryScope` restores the caller's real session
  // would itself fail `audit_log_append`'s RLS `WITH CHECK` for a
  // partner-scope caller: that policy admits a company-scoped row only when
  // `company_id = app_current_company()` (or `app_is_platform_scope()`), and
  // the restored session's `app.company_id` is `null` (see the comment on
  // `withTemporaryScope` above — company creation never widens INTO a
  // specific company scope, since the company doesn't exist until the
  // insert completes). So the audit write below stays inside the SAME
  // widened scope the insert used, with `companyId` additionally set to the
  // company that insert just produced — `app_is_platform_scope()` still
  // covers the platform-admin case, and `company_id = app_current_company()`
  // now covers the partner-admin case too.
  const created = await withTemporaryScope(client, userId, currentTenancy, vars, () =>
    insertCompanyWithDefaults(
      client,
      userId,
      vars,
      { ...input, partnerId },
      { scopeType: adminScope.scopeType, scopeId: adminScope.scopeType === 'partner' ? adminScope.partnerId : null },
      actor,
    ),
  );

  return created;
}

export async function updateCompany(
  client: PoolClient,
  userId: string,
  currentTenancy: TenancyContext,
  companyId: string,
  patch: repo.UpdateCompanyInput,
  actor: Actor = {},
): Promise<repo.CompanyRow> {
  let updated: repo.CompanyRow | null;
  let auditScope: { scopeType: 'company' | 'platform' | 'partner'; scopeId: string | null };

  // T-0601 (Q-TEN-02): the managing firm must have an active engagement on
  // this company. Read under a temporary platform session: the engagement
  // table is under RLS and the caller may be a plain company session.
  if (patch.caFirmId) {
    const engaged = await withTemporaryScope(
      client,
      userId,
      currentTenancy,
      { scopeType: 'platform', companyId: null, partnerId: null },
      () => repo.hasActiveEngagement(client, patch.caFirmId as string, companyId),
    );
    if (!engaged) throw new AppError('TENANCY_MANAGING_FIRM_NOT_ENGAGED');
  }

  if (currentTenancy.companyId === companyId) {
    if (patch.status === 'active') await assertCanReactivateCompany(client, companyId);
    updated = await withCompanyDbErrors(() => repo.updateCompany(client, companyId, patch));
    auditScope = { scopeType: 'company', scopeId: companyId };
  } else {
    // T-0607: the acting scope decides (see `actingAdminScope`); there is no
    // separate allow/deny branch on `myAdminScope`.
    const adminScope = await actingAdminScope(client, userId, currentTenancy);
    if (!adminScope) throw companyForbidden();
    // After the reach check, and only for the partner's own company: the update below refuses any other without a reason.
    if (patch.status === 'active') await assertCanReactivateCompany(client, companyId, adminScope.scopeType === 'partner' ? adminScope.partnerId : undefined);
    const vars =
      adminScope.scopeType === 'platform'
        ? { scopeType: 'platform' as const, companyId: null, partnerId: null }
        : { scopeType: 'partner' as const, companyId: null, partnerId: adminScope.partnerId };
    updated = await withTemporaryScope(client, userId, currentTenancy, vars, () =>
      withCompanyDbErrors(() => repo.updateCompany(client, companyId, patch)),
    );
    auditScope =
      adminScope.scopeType === 'platform'
        ? { scopeType: 'platform', scopeId: null }
        : { scopeType: 'partner', scopeId: adminScope.partnerId };
  }

  if (!updated) throw companyForbidden();

  // Previously missing entirely (T-0209) — every other mutation in this
  // module already wrote one. Uses `auditWriter.record()`, not `recordOn`,
  // for the same cross-scope reason `createCompany` above does: the widened
  // branch's live session has `company_id` unset, which would fail
  // `audit_log_append`'s RLS check for a real, non-null target company id.
  await auditWriter.record(
    {
      action: AUDIT_ACTIONS.COMPANY_UPDATED,
      scopeType: auditScope.scopeType,
      scopeId: auditScope.scopeId,
      companyId: updated.id,
      entityType: 'company',
      entityId: updated.id,
      summary: { patch },
    },
    actor,
  );

  return updated;
}

// ---------------------------------------------------------------- partners

/** The slug is the partner's sub-domain (Q-WL-01 A), so names the platform needs for itself are never given out. */
const RESERVED_PARTNER_SLUGS = new Set(['www', 'api', 'app', 'admin', 'mail', 'smtp', 'ftp', 'static', 'assets', 'cdn', 'status', 'support', 'help', 'docs', 'blog', 'login', 'auth', 'account', 'billing', 'platform']);

function slugTaken(): AppError {
  return new AppError('TENANCY_PARTNER_SLUG_TAKEN', undefined, { fieldIssues: { slug: [{ code: 'ALREADY_EXISTS' }] } });
}

/** T-5601: null when there is no such partner. The caller has already checked that the user may see it. */
export async function getPartnerSlug(client: PoolClient, partnerId: string): Promise<string | null> {
  return repo.findPartnerSlug(client, partnerId);
}

/** M44: can a new partner use this web address? */
export async function isPartnerSlugFree(client: PoolClient, slug: string): Promise<boolean> {
  return !RESERVED_PARTNER_SLUGS.has(slug) && !(await repo.partnerSlugExists(client, slug));
}

/**
 * Filtered by the partner ids the caller actually *reaches*
 * (`rbacService.callerReachablePartnerIds`, reading their real
 * `user_role_assignments`), not their currently *acting* scope (T-0209
 * finding 2). Acting scope under-returns for two real cases: a Partner Admin
 * who also holds a company assignment resolves to a neutral/empty acting
 * scope via `mySingleAssignment` and would see nothing despite reaching
 * their own partner; a platform-scope holder acting in company scope via
 * `X-Company-Id` would likewise see nothing, even though `GET /partners/:id`
 * (already reachability-based) returns `200` for that same partner. A
 * caller who reaches nothing gets an empty list, never a 403 (T-0205's rule
 * for `GET /companies`, extended here per the ticket's AC 8).
 */
export async function listPartners(client: PoolClient, userId: string, query: ListQuery): Promise<Paginated<repo.PartnerRow>> {
  const { column, dir } = parseSort(query.sort, PARTNER_SORT_COLUMNS, 'name');
  const reachable = await rbacService.callerReachablePartnerIds(userId);
  const scope: repo.ListPartnersFilter['scope'] = reachable.all ? 'all' : { partnerIds: reachable.ids };

  if (scope !== 'all' && scope.partnerIds.length === 0) return toPaginated([], 0, query.page, query.pageSize);

  const { rows, total } = await repo.listPartners(client, {
    scope,
    page: query.page,
    pageSize: query.pageSize,
    ...(query.search !== undefined ? { search: query.search } : {}),
    sortColumn: column as repo.ListPartnersFilter['sortColumn'],
    sortDir: dir,
  });
  return toPaginated(rows, total, query.page, query.pageSize);
}

/** `GET /partners/:id` — 404, never 403, on a partner the caller cannot reach: existence is not disclosed (T-0209 AC 3). */
export async function getPartner(client: PoolClient, userId: string, id: string): Promise<repo.PartnerRow> {
  const reachable = await rbacService.callerReachesScope(userId, 'partner', id);
  if (!reachable) throw new AppError('TENANCY_PARTNER_NOT_FOUND');
  const partner = await repo.findPartnerById(client, id);
  if (!partner) throw new AppError('TENANCY_PARTNER_NOT_FOUND');
  return partner;
}

/**
 * M44: the partner, when the request ACTS as platform or as exactly this partner; else 404. Stricter than `getPartner`
 * (reachability alone): what is read or written next runs under the request's own RLS session.
 */
export async function getPartnerInScope(client: PoolClient, tenancy: TenancyContext, id: string): Promise<repo.PartnerRow> {
  const allowed = tenancy.scopeType === 'platform' || (tenancy.scopeType === 'partner' && tenancy.scopeId === id);
  const partner = allowed ? await repo.findPartnerById(client, id) : null;
  if (!partner) throw new AppError('TENANCY_PARTNER_NOT_FOUND');
  return partner;
}

export async function createPartner(
  client: PoolClient,
  userId: string,
  input: { name: string; slug: string },
  actor: Actor = {},
): Promise<repo.PartnerRow> {
  const reachable = await rbacService.callerReachesScope(userId, 'platform', null);
  if (!reachable) throw new AppError('TENANCY_PARTNER_CREATE_FORBIDDEN');
  if (RESERVED_PARTNER_SLUGS.has(input.slug)) throw slugTaken();
  const created = await repo.insertPartner(client, input);
  if (!created) throw slugTaken();
  await recordOn(
    client,
    {
      action: AUDIT_ACTIONS.PARTNER_CREATED,
      scopeType: 'platform',
      scopeId: null,
      entityType: 'partner',
      entityId: created.id,
      summary: { name: created.name, slug: created.slug },
    },
    actor,
  );
  return created;
}

export async function updatePartner(
  client: PoolClient,
  userId: string,
  partnerId: string,
  patch: { name?: string; status?: 'active' | 'suspended' | 'closed' },
  actor: Actor = {},
): Promise<repo.PartnerRow> {
  // `hasReachableScope('partner', partnerId)` already includes "OR platform"
  // internally (rbac.repository.ts's `reachableScopeCondition`) — a single
  // call covers both rows of the ticket's permission table for this route.
  const reachable = await rbacService.callerReachesScope(userId, 'partner', partnerId);
  if (!reachable) throw new AppError('TENANCY_PARTNER_EDIT_FORBIDDEN');
  // Suspending or reopening a partner is the platform's decision: a suspended partner must not be able to lift it.
  if (patch.status !== undefined && !(await rbacService.callerReachesScope(userId, 'platform', null))) {
    throw new AppError('TENANCY_PARTNER_STATUS_FORBIDDEN');
  }
  const updated = await repo.updatePartner(client, partnerId, patch);
  if (!updated) throw new AppError('TENANCY_PARTNER_NOT_FOUND');
  await recordOn(
    client,
    {
      action: AUDIT_ACTIONS.PARTNER_UPDATED,
      scopeType: 'partner',
      scopeId: partnerId,
      entityType: 'partner',
      entityId: updated.id,
      summary: { patch },
    },
    actor,
  );
  return updated;
}

/** M44: counts for the partner list and page, read under the request's own session (RLS applies). */
export async function getPartnerTrees(client: PoolClient, partnerIds: string[]): Promise<Map<string, repo.PartnerTree>> {
  if (partnerIds.length === 0) return new Map();
  return new Map((await repo.countPartnerTrees(client, partnerIds)).map((tree) => [tree.partnerId, tree]));
}

export async function listPartnerFirms(client: PoolClient, partnerId: string): Promise<(repo.CaFirmRow & { activeClientCount: number })[]> {
  return repo.listPartnerFirms(client, partnerId);
}

// ---------------------------------------------------------------- ca_firms

/**
 * No JS-level containment on purpose — the request's own connection is
 * already scoped correctly by `tenancy.plugin.ts`, and migration 0004's
 * `ca_firms_tenant_isolation` policy does the entire filtering job (platform
 * / owning partner / the firm itself / an engaged company). `search`/`sort`/
 * pagination only narrow what RLS already let through.
 */
export async function listCaFirms(client: PoolClient, query: ListQuery): Promise<Paginated<repo.CaFirmRow>> {
  const { column, dir } = parseSort(query.sort, CA_FIRM_SORT_COLUMNS, 'name');
  const { rows, total } = await repo.listCaFirms(client, {
    page: query.page,
    pageSize: query.pageSize,
    ...(query.search !== undefined ? { search: query.search } : {}),
    sortColumn: column as repo.ListCaFirmsFilter['sortColumn'],
    sortDir: dir,
  });
  return toPaginated(rows, total, query.page, query.pageSize);
}

/** `GET /ca-firms/:id` — RLS hides a firm the caller cannot reach; a hidden row and a missing one both read as 404 here. */
export async function getCaFirm(client: PoolClient, id: string): Promise<repo.CaFirmRow> {
  const firm = await repo.findCaFirmById(client, id);
  if (!firm) throw new AppError('TENANCY_CA_FIRM_NOT_FOUND');
  return firm;
}

export async function createCaFirm(
  client: PoolClient,
  userId: string,
  tenancy: TenancyContext,
  input: { name: string; registrationNumber?: string | null; partnerId?: string },
  actor: Actor = {},
): Promise<repo.CaFirmRow> {
  const isPlatform = await rbacService.callerReachesScope(userId, 'platform', null);

  let partnerId: string | null;
  if (isPlatform) {
    // `partnerId` is honoured only for a platform-scope caller (T-0209) —
    // `null` mints an orphan, platform-only CA firm.
    partnerId = input.partnerId ?? null;
  } else {
    // A non-platform caller's own partner is used regardless of what is
    // sent; sending a DIFFERENT partner id is 403, not a silent override.
    const ownPartnerId = tenancy.scopeType === 'partner' ? tenancy.scopeId : null;
    if (!ownPartnerId) throw new AppError('TENANCY_CA_FIRM_CREATE_FORBIDDEN');
    if (input.partnerId && input.partnerId !== ownPartnerId) {
      throw new AppError('TENANCY_CA_FIRM_OTHER_PARTNER');
    }
    const reachable = await rbacService.callerReachesScope(userId, 'partner', ownPartnerId);
    if (!reachable) throw new AppError('TENANCY_CA_FIRM_CREATE_FORBIDDEN');
    partnerId = ownPartnerId;
  }

  // T-0209 finding 3: the JS containment check above passed (the caller
  // genuinely holds a platform or partner role), but the *live* RLS session
  // still reflects whatever the caller is currently acting as — which can be
  // narrower (e.g. a platform-role holder acting in company scope via
  // `X-Company-Id`). Without widening, `ca_firms`'s `WITH CHECK` (migration
  // 0004/0005) would reject the INSERT with a raw DB error instead of the
  // clean 403 the JS check already decided was wrong to throw. Same
  // `withTemporaryScope` fix `createCompany` already uses for this exact
  // problem — the widened scope is bounded by what `isPlatform`/`reachable`
  // just proved the caller holds, never by unvalidated request input.
  const vars = isPlatform
    ? { scopeType: 'platform' as const, companyId: null, partnerId: null }
    : { scopeType: 'partner' as const, companyId: null, partnerId };
  const created = await withTemporaryScope(client, userId, tenancy, vars, () =>
    repo.insertCaFirm(client, {
      name: input.name,
      registrationNumber: input.registrationNumber ?? null,
      partnerId,
    }),
  );
  await recordOn(
    client,
    {
      action: AUDIT_ACTIONS.CA_FIRM_CREATED,
      scopeType: partnerId ? 'partner' : 'platform',
      scopeId: partnerId,
      entityType: 'ca_firm',
      entityId: created.id,
      summary: { name: created.name, partnerId: created.partnerId },
    },
    actor,
  );
  return created;
}

export async function updateCaFirm(
  client: PoolClient,
  userId: string,
  tenancy: TenancyContext,
  id: string,
  patch: { name?: string; registrationNumber?: string | null; status?: 'active' | 'suspended' | 'closed' },
  actor: Actor = {},
): Promise<repo.CaFirmRow> {
  const existing = await repo.findCaFirmById(client, id);
  if (!existing) throw new AppError('TENANCY_CA_FIRM_NOT_FOUND');
  // Computed separately (rather than the single `hasReachableScope('partner',
  // existing.partnerId)` call this used to collapse to, which already covers
  // platform via its internal "OR platform" arm) because `isPlatform` is also
  // needed below to choose which scope to widen the write's RLS session into
  // (T-0209 finding 3).
  const isPlatform = await rbacService.callerReachesScope(userId, 'platform', null);
  const reachable = isPlatform || (await rbacService.callerReachesScope(userId, 'partner', existing.partnerId));
  if (!reachable) throw new AppError('TENANCY_CA_FIRM_EDIT_FORBIDDEN');

  // T-0209 finding 3: same live-session-vs-proven-reach mismatch as
  // `createCaFirm` above — widen to what the JS check just proved the caller
  // holds before writing, rather than letting the write run under whatever
  // narrower scope the caller happens to be acting in. An orphan firm
  // (`existing.partnerId === null`) is only ever reachable via the platform
  // branch, so `isPlatform` is guaranteed true whenever `partnerId` is null
  // here.
  const vars = isPlatform
    ? { scopeType: 'platform' as const, companyId: null, partnerId: null }
    : { scopeType: 'partner' as const, companyId: null, partnerId: existing.partnerId };
  const updated = await withTemporaryScope(client, userId, tenancy, vars, () => repo.updateCaFirm(client, id, patch));
  if (!updated) throw new AppError('TENANCY_CA_FIRM_NOT_FOUND');
  await recordOn(
    client,
    {
      action: AUDIT_ACTIONS.CA_FIRM_UPDATED,
      scopeType: updated.partnerId ? 'partner' : 'platform',
      scopeId: updated.partnerId,
      entityType: 'ca_firm',
      entityId: updated.id,
      summary: { patch },
    },
    actor,
  );
  return updated;
}

// ------------------------------------------------------------------ /me/scopes

/** `GET /me/scopes`: the caller's own assignments, grouped by distinct scope, with names. */
export async function listMyScopes(
  client: PoolClient,
  userId: string,
  currentTenancy: TenancyContext,
  query: ListQuery,
): Promise<Paginated<MyScopeEntry>> {
  const all = await withTemporaryScope(client, userId, currentTenancy, { scopeType: 'platform', companyId: null, partnerId: null }, () =>
    repo.listMyScopeRows(client, userId),
  );
  const needle = query.search?.toLowerCase();
  const filtered = needle ? all.filter((row) => row.name.toLowerCase().includes(needle)) : all;
  const start = (query.page - 1) * query.pageSize;
  return toPaginated(filtered.slice(start, start + query.pageSize), filtered.length, query.page, query.pageSize);
}

/** Display name of the scope an admitting assignment or acting scope names (for `/me/permissions`). */
export async function scopeDisplayName(
  client: PoolClient,
  userId: string,
  currentTenancy: TenancyContext,
  scope: AdmissionVia,
): Promise<string> {
  return nameOfVia(client, scope, restoreVarsOf(userId, currentTenancy));
}

// ------------------------------------------------- scope summary (T-0703)

export interface ScopeSummary {
  name: string;
  active: boolean;
}

/**
 * Name and active-ness of one company, CA firm or partner (partners carry no RLS), read on the caller's client
 * under whatever session it holds (RLS applies: a scope the session cannot see
 * reads as `null`). Used by the invitations flow for the e-mail text, the
 * invitation lists, and the "is this scope still active" check at acceptance.
 */
export async function describeScope(
  client: PoolClient,
  scope: { scopeType: 'company' | 'ca_firm' | 'partner'; scopeId: string },
): Promise<ScopeSummary | null> {
  const find = { company: repo.findCompanyById, ca_firm: repo.findCaFirmById, partner: repo.findPartnerById }[scope.scopeType];
  const row = await find(client, scope.scopeId);
  return row ? { name: row.name, active: row.status === 'active' } : null;
}

/**
 * T-0901: the managing firm of a company, when `companies.ca_firm_id` has an ACTIVE engagement on it.
 * Read-only and transaction-safe; used by `settings` to resolve the review policy (and later by M40).
 */
export async function getManagingEngagement(
  client: PoolClient,
  companyId: string,
): Promise<{ caFirmId: string; caFirmName: string; engagementId: string } | null> {
  return repo.findManagingEngagement(client, companyId);
}

/** T-1101: does `userId` have firm-wide reach on `firmId` (`company.create` at exactly that firm)? Read-only. */
export async function hasFirmWideReach(client: PoolClient, userId: string, firmId: string): Promise<boolean> {
  return firmWideReach(client, userId, firmId);
}

/** T-2601: the people of a firm who hold `permission`, with the clients each can reach. Read-only. */
export async function listFirmPeople(client: PoolClient, firmId: string, permission: string): Promise<FirmPerson[]> {
  return firmPeople(client, firmId, permission);
}
export type { FirmPerson };
