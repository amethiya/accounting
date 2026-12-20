import { type CompanyWithVia, type DiscoverCompaniesQuery, type DiscoveredCompany, type ListQuery, type MyScopeEntry, type Paginated } from '@books/shared';
import type { PoolClient } from 'pg';
import { type RestoreVars } from './tenancy.admission.js';
import * as repo from './tenancy.repository.js';
import { type AdmissionVia, type TenancyContext } from '../../common/context.js';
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
export declare function withTemporaryScope<T>(client: PoolClient, userId: string, currentTenancy: TenancyContext, vars: {
    scopeType: TenancyContext['scopeType'];
    companyId: string | null;
    partnerId: string | null;
    caFirmId?: string | null;
}, fn: () => Promise<T>): Promise<T>;
/** The request's real session variables, for restoring after a widened read or write. */
export declare function restoreVarsOf(userId: string, tenancy: TenancyContext): RestoreVars;
export declare function toPaginated<T>(rows: T[], total: number, page: number, pageSize: number): Paginated<T>;
/**
 * Validates `sort` (`field:asc|desc`, already regex-checked by the shared
 * `listQuery` schema) against a whitelist and maps the camelCase field name
 * to its snake_case column — the only string ever interpolated into an
 * `ORDER BY` clause, and only after this check passes (T-0209 AC 8: an
 * unlisted field is `400 VALIDATION_FAILED`, not silently ignored).
 */
export declare function parseSort(sort: string | undefined, allowed: Record<string, string>, defaultField: string): {
    column: string;
    dir: 'asc' | 'desc';
};
/**
 * `GET /companies` (#24): every company the caller is admitted to, once,
 * paginated and searchable, through the winning assignment (D2). It works
 * with no scope selected, so a user with two companies or 800 clients is
 * never stuck. A row is included only when its own `via` set holds
 * `company.view` (D7: the plugin only proved the key is held somewhere).
 */
export declare function discoverCompanies(client: PoolClient, userId: string, currentTenancy: TenancyContext, query: DiscoverCompaniesQuery): Promise<Paginated<DiscoveredCompany>>;
/** `GET /companies/:id`. */
export declare function getCompanyWithVia(client: PoolClient, userId: string, currentTenancy: TenancyContext, companyId: string): Promise<CompanyWithVia>;
/**
 * T-1302: the company's tax identity, for a module that issues tax documents. The caller is already
 * admitted to `companyId` (its session carries it); RLS scopes the read, nothing is taken from a client.
 */
export declare function getCompanyTaxProfile(client: PoolClient, companyId: string): Promise<{
    gstin: string | null;
    stateCode: string | null;
    name: string;
}>;
/**
 * T-4701 D6: company names for a set of ids, in one read, for the audit viewer's platform view. RLS scopes the
 * read (platform scope sees every company, anyone else only their own); an id that does not resolve is absent.
 */
export declare function getCompanyNames(client: PoolClient, ids: string[]): Promise<Map<string, string>>;
/**
 * T-1307: the partner a company belongs to (null when it has none), so a document is styled from that
 * partner's brand. The caller is already admitted to `companyId`; RLS scopes the read.
 */
export declare function getCompanyPartnerId(client: PoolClient, companyId: string): Promise<string | null>;
/** T-2302: the active partner behind a sub-domain label, or null (unknown, suspended or closed: indistinguishable). */
export declare function findActivePartnerIdBySlug(client: PoolClient, slug: string): Promise<string | null>;
/** T-2302: the partner a CA firm belongs to (null when none or not visible), so server output uses that partner's brand. */
export declare function getCaFirmPartnerId(client: PoolClient, caFirmId: string): Promise<string | null>;
/**
 * T-1306: for a background job (no request, no `X-Company-Id`). Applies the company RLS session for
 * `companyId` acting as `userId`, then resolves that user's admission with the SAME logic the tenancy
 * plugin uses (`resolveCompanyAdmission`). `tenancy.via` is null when the user is no longer admitted:
 * the caller must then treat the user as having no access. Nothing is taken from a client.
 */
export declare function openJobCompanySession(client: PoolClient, userId: string, companyId: string): Promise<TenancyContext>;
/** T-1306: a platform-scope read for a background job's scan (ids only). The caller's transaction ends it. */
export declare function openJobPlatformSession(client: PoolClient): Promise<void>;
/** Internal reads (e.g. the statement export header): the company only. */
export declare function getCompany(client: PoolClient, userId: string, currentTenancy: TenancyContext, companyId: string): Promise<repo.CompanyRow>;
/**
 * Confirms the caller may act as this company (the same admission
 * `tenancy.plugin.ts` applies to `X-Company-Id`) and audits the switch with
 * the admitting `via`. Does not mutate any server-side "current company":
 * the client starts sending `X-Company-Id: <this id>` from here on.
 */
export declare function switchCompany(client: PoolClient, userId: string, currentTenancy: TenancyContext, companyId: string, actor?: Actor): Promise<CompanyWithVia>;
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
export declare function insertCompanyWithDefaults(client: PoolClient, userId: string, vars: {
    scopeType: TenancyContext['scopeType'];
    companyId: null;
    partnerId: string | null;
}, input: repo.CreateCompanyInput, audit: {
    scopeType: TenancyContext['scopeType'];
    scopeId: string | null;
}, actor: Actor): Promise<repo.CompanyRow>;
/**
 * Only a platform-scope or partner-scope role assignment may mint a new
 * company (the forced RLS `WITH CHECK` on `companies` requires
 * `app_is_platform_scope()` or a matching `partner_id`, which a plain
 * company-scope caller can never satisfy for a row that doesn't exist yet —
 * see migration 0001).
 */
export declare function createCompany(client: PoolClient, userId: string, currentTenancy: TenancyContext, input: repo.CreateCompanyInput, actor?: Actor): Promise<repo.CompanyRow>;
export declare function updateCompany(client: PoolClient, userId: string, currentTenancy: TenancyContext, companyId: string, patch: repo.UpdateCompanyInput, actor?: Actor): Promise<repo.CompanyRow>;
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
export declare function listPartners(client: PoolClient, userId: string, query: ListQuery): Promise<Paginated<repo.PartnerRow>>;
/** `GET /partners/:id` — 404, never 403, on a partner the caller cannot reach: existence is not disclosed (T-0209 AC 3). */
export declare function getPartner(client: PoolClient, userId: string, id: string): Promise<repo.PartnerRow>;
export declare function createPartner(client: PoolClient, userId: string, input: {
    name: string;
    slug: string;
}, actor?: Actor): Promise<repo.PartnerRow>;
export declare function updatePartner(client: PoolClient, userId: string, partnerId: string, patch: {
    name?: string;
    status?: 'active' | 'suspended' | 'closed';
}, actor?: Actor): Promise<repo.PartnerRow>;
/**
 * No JS-level containment on purpose — the request's own connection is
 * already scoped correctly by `tenancy.plugin.ts`, and migration 0004's
 * `ca_firms_tenant_isolation` policy does the entire filtering job (platform
 * / owning partner / the firm itself / an engaged company). `search`/`sort`/
 * pagination only narrow what RLS already let through.
 */
export declare function listCaFirms(client: PoolClient, query: ListQuery): Promise<Paginated<repo.CaFirmRow>>;
/** `GET /ca-firms/:id` — RLS hides a firm the caller cannot reach; a hidden row and a missing one both read as 404 here. */
export declare function getCaFirm(client: PoolClient, id: string): Promise<repo.CaFirmRow>;
export declare function createCaFirm(client: PoolClient, userId: string, tenancy: TenancyContext, input: {
    name: string;
    registrationNumber?: string | null;
    partnerId?: string;
}, actor?: Actor): Promise<repo.CaFirmRow>;
export declare function updateCaFirm(client: PoolClient, userId: string, tenancy: TenancyContext, id: string, patch: {
    name?: string;
    registrationNumber?: string | null;
    status?: 'active' | 'suspended' | 'closed';
}, actor?: Actor): Promise<repo.CaFirmRow>;
/** `GET /me/scopes`: the caller's own assignments, grouped by distinct scope, with names. */
export declare function listMyScopes(client: PoolClient, userId: string, currentTenancy: TenancyContext, query: ListQuery): Promise<Paginated<MyScopeEntry>>;
/** Display name of the scope an admitting assignment or acting scope names (for `/me/permissions`). */
export declare function scopeDisplayName(client: PoolClient, userId: string, currentTenancy: TenancyContext, scope: AdmissionVia): Promise<string>;
export interface ScopeSummary {
    name: string;
    active: boolean;
}
/**
 * Name and active-ness of one company or CA firm, read on the caller's client
 * under whatever session it holds (RLS applies: a scope the session cannot see
 * reads as `null`). Used by the invitations flow for the e-mail text, the
 * invitation lists, and the "is this scope still active" check at acceptance.
 */
export declare function describeScope(client: PoolClient, scope: {
    scopeType: 'company' | 'ca_firm';
    scopeId: string;
}): Promise<ScopeSummary | null>;
/**
 * T-0901: the managing firm of a company, when `companies.ca_firm_id` has an ACTIVE engagement on it.
 * Read-only and transaction-safe; used by `settings` to resolve the review policy (and later by M40).
 */
export declare function getManagingEngagement(client: PoolClient, companyId: string): Promise<{
    caFirmId: string;
    caFirmName: string;
    engagementId: string;
} | null>;
/** T-1101: does `userId` have firm-wide reach on `firmId` (`company.create` at exactly that firm)? Read-only. */
export declare function hasFirmWideReach(client: PoolClient, userId: string, firmId: string): Promise<boolean>;
