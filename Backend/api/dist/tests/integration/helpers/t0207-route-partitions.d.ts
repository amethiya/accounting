import type { EnumeratedRoute } from './t0207-route-matrix.js';
/**
 * T-0207 finding 1 fix — the eight route-surface partitions the matrix is
 * split across (purely for `security.plugin.ts`'s 100 req/min-per-instance
 * budget: `tests/integration/rbac-matrix-{tenancy-a..d,rbac-module-a,
 * rbac-module-b,auth,audit-health}.test.ts`), extracted to ONE shared
 * module instead of eight hand-kept, independently-edited inline filters.
 *
 * Each predicate here is the single source of truth for "which matrix file
 * owns this route" — the eight matrix test files import their own predicate
 * from here rather than repeating it, and `rbac-matrix-partition-coverage
 * .test.ts` imports every predicate to prove their union is exactly the
 * live route set (no route left unclaimed, no route claimed twice).
 *
 * Reviewer's proof that this needed fixing: they added an unprotected route
 * to `tenancy.routes.ts` (no `config` at all) and every matrix file — plus
 * the ten existing suites — stayed green, because nothing asserted the
 * eight filters' union covered the whole app. A route with zero permission
 * enforcement went completely unnoticed. The coverage test below is what
 * makes that scenario fail loudly instead.
 */
export interface RoutePartition {
    /** Matches the matrix test file name that owns this slice, e.g. "tenancy-a". */
    name: string;
    predicate: (route: EnumeratedRoute) => boolean;
}
/** `rbac-matrix-tenancy-a.test.ts` — companies: list/get/switch/create/update. */
export declare const isTenancyCompaniesRoute: (r: EnumeratedRoute) => boolean;
/** `rbac-matrix-tenancy-b.test.ts` — partners. */
export declare const isTenancyPartnersRoute: (r: EnumeratedRoute) => boolean;
/** `rbac-matrix-tenancy-c.test.ts` — ca-firms. */
export declare const isTenancyCaFirmsRoute: (r: EnumeratedRoute) => boolean;
/** `rbac-matrix-tenancy-d.test.ts` — company_memberships. */
export declare const isTenancyMembershipsRoute: (r: EnumeratedRoute) => boolean;
/** `rbac-matrix-rbac-module-a.test.ts` — permissions/roles. */
export declare const isRbacModuleARoute: (r: EnumeratedRoute) => boolean;
/** `rbac-matrix-rbac-module-b.test.ts` — role-assignments/effective-permissions. */
export declare const isRbacModuleBRoute: (r: EnumeratedRoute) => boolean;
/** `rbac-matrix-auth.test.ts` — the entire auth module, `/events`, and `/users/:userId/sessions*`. */
export declare const isAuthModuleRoute: (r: EnumeratedRoute) => boolean;
/** `rbac-matrix-audit-health.test.ts` — audit and health. */
export declare const isAuditHealthRoute: (r: EnumeratedRoute) => boolean;
/** `rbac-matrix-masters-a.test.ts` — ledger-groups, ledgers. */
export declare const isMastersLedgerGroupsOrLedgersRoute: (r: EnumeratedRoute) => boolean;
/** `rbac-matrix-masters-b.test.ts` — parties, items. */
export declare const isMastersPartiesOrItemsRoute: (r: EnumeratedRoute) => boolean;
/** `rbac-matrix-masters-c.test.ts` — bank-accounts, tax-rates. */
export declare const isMastersBankAccountsOrTaxRatesRoute: (r: EnumeratedRoute) => boolean;
/** `rbac-matrix-masters-d.test.ts` — hsn-codes, expense-categories. */
export declare const isMastersHsnCodesOrExpenseCategoriesRoute: (r: EnumeratedRoute) => boolean;
/**
 * Every partition, in one place — this array IS the coverage contract.
 * Adding a ninth matrix file means adding its predicate here too, or the
 * coverage test has no way to know about it.
 */
export declare const ALL_ROUTE_PARTITIONS: RoutePartition[];
