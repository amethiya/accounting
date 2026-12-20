import type { PoolClient } from 'pg';
import type { ScopeType } from '../../common/context.js';
/**
 * Plain, parameterised SQL against the per-request client (`request.pg`,
 * decorated by `plugins/tenancy.plugin.ts`) rather than the drizzle query
 * builder. Every query in this file runs behind forced row-level security
 * (HANDOFF §5.4, §9.8) and several of them deliberately change the RLS
 * session variables mid-request (see `tenancy.session.ts`); writing that out
 * as explicit SQL keeps exactly what each query is allowed to see visible at
 * the call site, which matters more here than the usual ORM convenience.
 */
export interface CompanyRow {
    id: string;
    partnerId: string | null;
    caFirmId: string | null;
    name: string;
    legalName: string | null;
    gstin: string | null;
    pan: string | null;
    stateCode: string | null;
    financialYearStartMonth: number;
    status: 'active' | 'suspended' | 'closed';
    /** T-0704 profile columns (all nullable except currency). */
    addressLine1: string | null;
    addressLine2: string | null;
    city: string | null;
    pincode: string | null;
    phone: string | null;
    email: string | null;
    currency: 'INR';
    entityType: CompanyEntityTypeValue | null;
    /** Logo metadata. The storage key is deliberately NOT here: see `findCompanyLogoKey`. */
    logoContentType: string | null;
    logoSha256: string | null;
    logoUpdatedAt: string | null;
    createdAt: string;
    updatedAt: string;
}
export type CompanyEntityTypeValue = 'proprietorship' | 'partnership' | 'llp' | 'private_limited' | 'public_limited';
export interface CompanyDbRow {
    id: string;
    partner_id: string | null;
    ca_firm_id: string | null;
    name: string;
    legal_name: string | null;
    gstin: string | null;
    pan: string | null;
    state_code: string | null;
    financial_year_start_month: number;
    status: 'active' | 'suspended' | 'closed';
    address_line1: string | null;
    address_line2: string | null;
    city: string | null;
    pincode: string | null;
    phone: string | null;
    email: string | null;
    currency: string;
    entity_type: CompanyEntityTypeValue | null;
    logo_content_type: string | null;
    logo_sha256: string | null;
    logo_updated_at: string | null;
    created_at: string;
    updated_at: string;
}
export declare function mapCompanyRow(row: CompanyDbRow): CompanyRow;
export declare const COMPANY_COLUMNS = "id, partner_id, ca_firm_id, name, legal_name, gstin, pan, state_code,\n  financial_year_start_month, status, address_line1, address_line2, city, pincode, phone, email, currency,\n  entity_type, logo_content_type, logo_sha256, logo_updated_at, created_at, updated_at";
/**
 * Whether the user holds at least one role assignment at EXACTLY this scope
 * (`X-Scope`, T-0601 D6). `user_role_assignments` carries no RLS (migration
 * 0001 only forces it on the tenancy tables themselves), so this is a plain,
 * unconditional read and safe as a bootstrap check before any session
 * variable is set. Company admission is not here: see `tenancy.admission.ts`.
 */
export declare function holdsAssignmentInScope(client: PoolClient, userId: string, scopeType: ScopeType, scopeId: string | null): Promise<boolean>;
/** Whether the user holds a platform-scope assignment, or a partner-scope one (and which partner). */
export declare function myAdminScope(client: PoolClient, userId: string): Promise<{
    scopeType: 'platform';
} | {
    scopeType: 'partner';
    partnerId: string;
} | null>;
export interface OwnScopeAssignment {
    scopeType: ScopeType;
    scopeId: string | null;
}
/**
 * The caller's own scope, when unambiguous — B7 fix. `tenancy.plugin.ts` used
 * to hard-code `scopeType: 'company'` for every request without an
 * `X-Company-Id` header, which 403'd every partner- and ca_firm-scoped role
 * on every route (there is no header equivalent of `X-Company-Id` for those
 * scopes to select with). This mirrors the exact rule
 * `auth.service.ts`'s `resolveDefaultScope` already applies at login: a user
 * holding exactly one distinct scope across their role assignments has an
 * unambiguous scope to act in; zero or more than one stays unresolved and
 * requires an explicit selection (today, only company selection has one:
 * `X-Company-Id`). Reads `user_role_assignments`, which carries no RLS (see
 * `isCompanyAssigned`'s comment above), so this is safe to call before any
 * session variable has been set for the request.
 */
export declare function mySingleAssignment(client: PoolClient, userId: string): Promise<OwnScopeAssignment | null>;
export declare function findCompanyById(client: PoolClient, companyId: string): Promise<CompanyRow | null>;
export interface CreateCompanyInput {
    name: string;
    legalName?: string | null;
    gstin?: string | null;
    pan?: string | null;
    stateCode?: string | null;
    financialYearStartMonth?: number;
    caFirmId?: string | null;
    partnerId: string | null;
}
export declare function insertCompany(client: PoolClient, input: CreateCompanyInput): Promise<CompanyRow>;
export interface UpdateCompanyInput {
    name?: string;
    legalName?: string | null;
    gstin?: string | null;
    pan?: string | null;
    stateCode?: string | null;
    financialYearStartMonth?: number;
    caFirmId?: string | null;
    status?: 'active' | 'suspended' | 'closed';
}
/** No DELETE route exists for companies (HANDOFF rule 10; T-0205 AC — status becomes `closed` instead). */
export declare function updateCompany(client: PoolClient, companyId: string, patch: UpdateCompanyInput): Promise<CompanyRow | null>;
export interface PartnerRow {
    id: string;
    name: string;
    slug: string;
    status: 'active' | 'suspended' | 'closed';
    createdAt: string;
    updatedAt: string;
}
export interface ListPartnersFilter {
    /**
     * `'all'` for a platform-scope caller; the exact set of partner ids the
     * caller actually reaches otherwise (T-0209 finding 2 —
     * `rbacService.callerReachablePartnerIds`, not the caller's merely
     * *acting* scope). `tenancy.service.ts` returns an empty page without
     * calling this at all when that set is empty.
     */
    scope: 'all' | {
        partnerIds: string[];
    };
    page: number;
    pageSize: number;
    search?: string;
    /** Already validated against a whitelist by tenancy.service.ts — never raw user input. */
    sortColumn: 'name' | 'slug' | 'status' | 'created_at';
    sortDir: 'asc' | 'desc';
}
/**
 * `partners` carries no RLS (migration 0001 forces it only on companies,
 * company_memberships, ca_firm_clients, ca_firms, audit_log, user_sessions —
 * see that file's header comment), so narrowing "which partners can this
 * caller see" is this module's job, not the database's.
 */
export declare function listPartners(client: PoolClient, filter: ListPartnersFilter): Promise<{
    rows: PartnerRow[];
    total: number;
}>;
export declare function findPartnerById(client: PoolClient, partnerId: string): Promise<PartnerRow | null>;
/** T-2302: the id of an ACTIVE partner with this slug (host-to-brand resolution). Partners carry no RLS. */
export declare function findActivePartnerIdBySlug(client: PoolClient, slug: string): Promise<string | null>;
export declare function insertPartner(client: PoolClient, input: {
    name: string;
    slug: string;
}): Promise<PartnerRow>;
export declare function updatePartner(client: PoolClient, partnerId: string, patch: {
    name?: string;
    status?: 'active' | 'suspended' | 'closed';
}): Promise<PartnerRow | null>;
export interface CaFirmRow {
    id: string;
    partnerId: string | null;
    name: string;
    registrationNumber: string | null;
    status: 'active' | 'suspended' | 'closed';
    createdAt: string;
    updatedAt: string;
}
export interface ListCaFirmsFilter {
    page: number;
    pageSize: number;
    search?: string;
    /** Already validated against a whitelist by tenancy.service.ts — never raw user input. */
    sortColumn: 'name' | 'status' | 'created_at';
    sortDir: 'asc' | 'desc';
}
/**
 * RLS-scoped: platform sees all, a partner sees its own, a `ca_firm`-scoped
 * caller sees itself (migration 0004, T-0209), a company sees the firms
 * engaged as its client. No JS-level containment here on purpose — the
 * `ca_firms_tenant_isolation` policy on the request's own connection already
 * does the whole job; `search`/`sort`/pagination only narrow what RLS already
 * let through.
 */
export declare function listCaFirms(client: PoolClient, filter: ListCaFirmsFilter): Promise<{
    rows: CaFirmRow[];
    total: number;
}>;
export declare function findCaFirmById(client: PoolClient, id: string): Promise<CaFirmRow | null>;
export declare function insertCaFirm(client: PoolClient, input: {
    name: string;
    registrationNumber?: string | null;
    partnerId: string | null;
}): Promise<CaFirmRow>;
export declare function updateCaFirm(client: PoolClient, id: string, patch: {
    name?: string;
    registrationNumber?: string | null;
    status?: 'active' | 'suspended' | 'closed';
}): Promise<CaFirmRow | null>;
export interface MyScopeRow {
    scopeType: ScopeType;
    scopeId: string | null;
    name: string;
    roles: {
        slug: string;
        name: string;
    }[];
}
/**
 * The caller's own assignments grouped by distinct scope, with the scope's
 * display name (T-0601 /me/scopes). Bound to `$1` = the caller's own user id.
 * Names come from tables under forced RLS, so the CALLER wraps this in a
 * temporary platform read (see `tenancy.service.ts`).
 */
export declare function listMyScopeRows(client: PoolClient, userId: string): Promise<MyScopeRow[]>;
/** Whether `caFirmId` has an ACTIVE engagement on `companyId` (Q-TEN-02: the managing firm must). Caller sets the session. */
export declare function hasActiveEngagement(client: PoolClient, caFirmId: string, companyId: string): Promise<boolean>;
export interface ManagingEngagementRow {
    caFirmId: string;
    caFirmName: string;
    engagementId: string;
}
/**
 * T-0901: the company's managing firm (`companies.ca_firm_id`) when it has an ACTIVE engagement on it, else null.
 * Read-only; company-session RLS already admits both reads.
 */
export declare function findManagingEngagement(client: PoolClient, companyId: string): Promise<ManagingEngagementRow | null>;
