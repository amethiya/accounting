/** `rbac-matrix-tenancy-a.test.ts` — companies: list/get/switch/create/update. */
export const isTenancyCompaniesRoute = (r) => (r.url === '/api/v1/companies' && (r.method === 'GET' || r.method === 'POST')) ||
    (r.url === '/api/v1/companies/:id' && (r.method === 'GET' || r.method === 'PATCH')) ||
    (r.url === '/api/v1/companies/:id/switch' && r.method === 'POST');
/** `rbac-matrix-tenancy-b.test.ts` — partners. */
export const isTenancyPartnersRoute = (r) => r.url === '/api/v1/partners' || r.url === '/api/v1/partners/:id';
/** `rbac-matrix-tenancy-c.test.ts` — ca-firms. */
export const isTenancyCaFirmsRoute = (r) => r.url === '/api/v1/ca-firms' || r.url === '/api/v1/ca-firms/:id';
/** `rbac-matrix-tenancy-d.test.ts` — company_memberships. */
export const isTenancyMembershipsRoute = (r) => r.url === '/api/v1/companies/:id/memberships' || r.url === '/api/v1/companies/:id/memberships/:membershipId';
/** `rbac-matrix-rbac-module-a.test.ts` — permissions/roles. */
export const isRbacModuleARoute = (r) => ['/api/v1/permissions', '/api/v1/roles', '/api/v1/roles/:roleId', '/api/v1/roles/:roleId/permissions'].includes(r.url);
/** `rbac-matrix-rbac-module-b.test.ts` — role-assignments/effective-permissions. */
export const isRbacModuleBRoute = (r) => [
    '/api/v1/users/:userId/role-assignments',
    '/api/v1/users/:userId/role-assignments/:assignmentId',
    '/api/v1/users/:userId/effective-permissions',
].includes(r.url);
/** `rbac-matrix-auth.test.ts` — the entire auth module, `/events`, and `/users/:userId/sessions*`. */
export const isAuthModuleRoute = (r) => r.url.startsWith('/api/v1/auth') || r.url === '/api/v1/events' || r.url.startsWith('/api/v1/users/:userId/sessions');
/** `rbac-matrix-audit-health.test.ts` — audit and health. */
export const isAuditHealthRoute = (r) => r.url === '/api/v1/audit' || r.url === '/api/v1/health';
/**
 * T-0301 — the masters module's 40 routes (five per resource, across eight
 * resources), split two-resources-per-file for the same rate-limit-budget
 * reason T-0207's own predicates above are split (`security.plugin.ts`
 * allows 100 req/min/instance; 40 routes x 16 roles is ~640 requests — see
 * the ticket's Tests section). Matched by URL prefix, which covers all five
 * of a resource's routes (`/masters/<r>`, `/masters/<r>/:id`,
 * `/masters/<r>/:id/status`) with one predicate each.
 */
const mastersResourcePrefix = (resource) => (r) => r.url.startsWith(`/api/v1/masters/${resource}`);
/** `rbac-matrix-masters-a.test.ts` — ledger-groups, ledgers. */
export const isMastersLedgerGroupsOrLedgersRoute = (r) => mastersResourcePrefix('ledger-groups')(r) || mastersResourcePrefix('ledgers')(r);
/** `rbac-matrix-masters-b.test.ts` — parties, items. */
export const isMastersPartiesOrItemsRoute = (r) => mastersResourcePrefix('parties')(r) || mastersResourcePrefix('items')(r);
/** `rbac-matrix-masters-c.test.ts` — bank-accounts, tax-rates. */
export const isMastersBankAccountsOrTaxRatesRoute = (r) => mastersResourcePrefix('bank-accounts')(r) || mastersResourcePrefix('tax-rates')(r);
/** `rbac-matrix-masters-d.test.ts` — hsn-codes, expense-categories. */
export const isMastersHsnCodesOrExpenseCategoriesRoute = (r) => mastersResourcePrefix('hsn-codes')(r) || mastersResourcePrefix('expense-categories')(r);
/**
 * Every partition, in one place — this array IS the coverage contract.
 * Adding a ninth matrix file means adding its predicate here too, or the
 * coverage test has no way to know about it.
 */
export const ALL_ROUTE_PARTITIONS = [
    { name: 'tenancy-a (companies)', predicate: isTenancyCompaniesRoute },
    { name: 'tenancy-b (partners)', predicate: isTenancyPartnersRoute },
    { name: 'tenancy-c (ca-firms)', predicate: isTenancyCaFirmsRoute },
    { name: 'tenancy-d (memberships)', predicate: isTenancyMembershipsRoute },
    { name: 'rbac-module-a (permissions/roles)', predicate: isRbacModuleARoute },
    { name: 'rbac-module-b (role-assignments)', predicate: isRbacModuleBRoute },
    { name: 'auth (auth/events/sessions)', predicate: isAuthModuleRoute },
    { name: 'audit-health (audit/health)', predicate: isAuditHealthRoute },
    { name: 'masters-a (ledger-groups/ledgers)', predicate: isMastersLedgerGroupsOrLedgersRoute },
    { name: 'masters-b (parties/items)', predicate: isMastersPartiesOrItemsRoute },
    { name: 'masters-c (bank-accounts/tax-rates)', predicate: isMastersBankAccountsOrTaxRatesRoute },
    { name: 'masters-d (hsn-codes/expense-categories)', predicate: isMastersHsnCodesOrExpenseCategoriesRoute },
];
//# sourceMappingURL=t0207-route-partitions.js.map