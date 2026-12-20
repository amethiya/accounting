import type { PoolClient } from 'pg';
import { type SessionVars } from './tenancy.session.js';
import type { AdmissionVia, ScopeType } from '../../common/context.js';
/**
 * T-0601 D2/D3/D11 — who may open a company's books, and through which
 * assignment. The ONLY place that decides company admission; the tenancy
 * plugin, `GET /companies` and `GET /companies/:id` all call it.
 *
 * Precedence, first match wins (ties inside a tier break by `scope_id`
 * ascending, so one (user, company) always has one deterministic answer):
 *   1. a company assignment on the company;
 *   2. a ca_firm assignment on firm F with an ACTIVE engagement (F, company),
 *      an active firm, and either firm-wide reach or a staff row for the user;
 *   3. a partner assignment on partner P where `companies.partner_id = P`, and
 *      the partner is active;
 *   4. a platform assignment.
 *
 * Firm-wide reach (D3) = the user's roles at exactly `ca_firm:F` include
 * `company.create`. It keys off the permission, not a role slug, so a cloned
 * role behaves the same way.
 *
 * Admission is NOT cached (D5): it is one indexed query per request, so
 * revoking an engagement or removing a staff row bites on the very next
 * request. It reads the permission rows from Postgres directly, not Redis.
 *
 * Everything here runs under a temporary PLATFORM session on the request's
 * transaction (D11): the tenancy tables are `FORCE ROW LEVEL SECURITY`, so a
 * bootstrap read needs one, and keeping the widened reads in this one file
 * keeps them auditable. The caller's real session variables are restored in a
 * `finally`, and every query is bound to the caller's own user id.
 */
/** Session variables that must be put back once a widened read finishes. */
export type RestoreVars = Pick<SessionVars, 'userId' | 'scopeType' | 'companyId' | 'partnerId' | 'caFirmId'>;
/**
 * T-1101: firm-wide reach for user `userId` on firm `firmId`, read straight from Postgres (not the Redis
 * permission cache) with the SAME predicate admission uses, so the reach rule stays in this one file.
 */
export declare function hasFirmWideReach(client: PoolClient, userId: string, firmId: string): Promise<boolean>;
export interface Admission {
    via: AdmissionVia;
}
export declare function resolveCompanyAdmission(client: PoolClient, userId: string, companyId: string, restore: RestoreVars): Promise<Admission | null>;
export interface DiscoveryQuery {
    page: number;
    pageSize: number;
    search?: string | undefined;
    sortColumn: 'name' | 'created_at';
    sortDir: 'asc' | 'desc';
    /** Only rows admitted through this tier. */
    viaType?: ScopeType | undefined;
}
export interface DiscoveredCompanyRow {
    id: string;
    name: string;
    legalName: string | null;
    gstin: string | null;
    stateCode: string | null;
    status: 'active' | 'suspended' | 'closed';
    partnerId: string | null;
    via: {
        scopeType: ScopeType;
        scopeId: string | null;
        name: string;
    };
}
/**
 * The paginated discovery query: every company the user is admitted to, once,
 * through the winning assignment (`DISTINCT ON (company_id)` by D2 precedence),
 * keeping only rows whose winning `via` is in `allowedVia` — the service passes
 * the scopes whose roles hold `company.view` (AC 9: the key is checked against
 * the target's own `via` set, with no fall-through to a lower tier).
 */
export declare function listReachableCompanies(client: PoolClient, userId: string, query: DiscoveryQuery, allowedVia: AdmissionVia[], restore: RestoreVars): Promise<{
    rows: DiscoveredCompanyRow[];
    total: number;
}>;
/** Display name of an admitting scope (for `via.name`), read under the same bootstrap session. */
export declare function nameOfVia(client: PoolClient, via: AdmissionVia, restore: RestoreVars): Promise<string>;
