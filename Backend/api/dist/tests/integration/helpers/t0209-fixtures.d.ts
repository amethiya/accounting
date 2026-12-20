import type { Client } from 'pg';
/**
 * Shared fixture helpers for the T-0209 (tenancy routes completion) and
 * T-0207 (RBAC matrix) test suites. Every function here uses the OWNER
 * connection (`DATABASE_MIGRATION_URL`, bypasses RLS) — exactly like
 * `seed-demo.ts` and `tenancy.rls.test.ts`'s own fixture setup — because
 * this is test setup, not the thing under test.
 */
export interface DemoIds {
    partnerId: string;
    caFirmId: string;
    companyAId: string;
    companyBId: string;
}
/** Reads the ids of the single demo partner/CA-firm/two companies `seed-demo.ts` creates. */
export declare function loadDemoIds(adminClient: Client): Promise<DemoIds>;
export declare function demoUserId(adminClient: Client, roleSlug: string): Promise<string>;
export interface ForeignFixtures {
    foreignPartnerId: string;
    foreignCaFirmId: string;
    foreignCompanyId: string;
}
/** A second partner/CA-firm/company, completely unrelated to the demo seed's single partner — for cross-tenant/containment tests. */
export declare function createForeignFixtures(adminClient: Client, tag: string): Promise<ForeignFixtures>;
/** Fixed password for every user this helper creates. */
export declare const FIXTURE_PASSWORD = "Fixture@98765";
export interface CreatedUser {
    userId: string;
    email: string;
}
/** A fresh user with exactly one role assignment in the given scope. */
export declare function createScopedUser(adminClient: Client, opts: {
    tag: string;
    roleSlug: string;
    scopeType: 'platform' | 'partner' | 'ca_firm' | 'company';
    scopeId: string | null;
}): Promise<CreatedUser>;
/** Adds a SECOND role assignment to an existing user, to create an ambiguous (>1 assignment) acting scope. */
export declare function addSecondAssignment(adminClient: Client, userId: string, roleSlug: string, scopeType: 'platform' | 'partner' | 'ca_firm' | 'company', scopeId: string | null): Promise<void>;
/** A throwaway user with no role assignments at all — a valid membership target that grants nothing. */
export declare function createBareUser(adminClient: Client, tag: string): Promise<CreatedUser>;
