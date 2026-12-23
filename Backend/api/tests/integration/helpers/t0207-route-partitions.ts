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
export const isTenancyCompaniesRoute = (r: EnumeratedRoute): boolean =>
  (r.url === '/api/v1/companies' && (r.method === 'GET' || r.method === 'POST')) ||
  (r.url === '/api/v1/companies/:id' && (r.method === 'GET' || r.method === 'PATCH')) ||
  (r.url === '/api/v1/companies/:id/switch' && r.method === 'POST');

/** `rbac-matrix-tenancy-b.test.ts` — partners. */
export const isTenancyPartnersRoute = (r: EnumeratedRoute): boolean =>
  r.url === '/api/v1/partners' || r.url === '/api/v1/partners/:id';

/** `rbac-matrix-tenancy-c.test.ts` — ca-firms. */
export const isTenancyCaFirmsRoute = (r: EnumeratedRoute): boolean =>
  r.url === '/api/v1/ca-firms' || r.url === '/api/v1/ca-firms/:id';

/** `rbac-matrix-tenancy-d.test.ts` — company_memberships. */
export const isTenancyMembershipsRoute = (r: EnumeratedRoute): boolean =>
  r.url === '/api/v1/companies/:id/memberships' || r.url === '/api/v1/companies/:id/memberships/:membershipId';

/** `rbac-matrix-rbac-module-a.test.ts` — permissions/roles. */
export const isRbacModuleARoute = (r: EnumeratedRoute): boolean =>
  ['/api/v1/permissions', '/api/v1/roles', '/api/v1/roles/:roleId', '/api/v1/roles/:roleId/permissions'].includes(r.url);

/** `rbac-matrix-rbac-module-b.test.ts` — role-assignments/effective-permissions. */
export const isRbacModuleBRoute = (r: EnumeratedRoute): boolean =>
  [
    '/api/v1/users/:userId/role-assignments',
    '/api/v1/users/:userId/role-assignments/:assignmentId',
    '/api/v1/users/:userId/effective-permissions',
  ].includes(r.url);

/** `rbac-matrix-auth.test.ts` — the entire auth module, `/events`, and `/users/:userId/sessions*`. */
export const isAuthModuleRoute = (r: EnumeratedRoute): boolean =>
  r.url.startsWith('/api/v1/auth') || r.url === '/api/v1/events' || r.url.startsWith('/api/v1/users/:userId/sessions');

/** `rbac-matrix-audit-health.test.ts` — audit and health. */
export const isAuditHealthRoute = (r: EnumeratedRoute): boolean => r.url === '/api/v1/audit' || r.url === '/api/v1/health';

/**
 * T-0301 — the masters module's 40 routes (five per resource, across eight
 * resources), split two-resources-per-file for the same rate-limit-budget
 * reason T-0207's own predicates above are split (`security.plugin.ts`
 * allows 100 req/min/instance; 40 routes x 16 roles is ~640 requests — see
 * the ticket's Tests section). Matched by URL prefix, which covers all five
 * of a resource's routes (`/masters/<r>`, `/masters/<r>/:id`,
 * `/masters/<r>/:id/status`) with one predicate each.
 */
const mastersResourcePrefix = (resource: string) => (r: EnumeratedRoute): boolean => r.url.startsWith(`/api/v1/masters/${resource}`);

/** `rbac-matrix-masters-a.test.ts` — ledger-groups, ledgers. */
export const isMastersLedgerGroupsOrLedgersRoute = (r: EnumeratedRoute): boolean =>
  mastersResourcePrefix('ledger-groups')(r) || mastersResourcePrefix('ledgers')(r);

/** `rbac-matrix-masters-b.test.ts` — parties, items. */
export const isMastersPartiesOrItemsRoute = (r: EnumeratedRoute): boolean =>
  mastersResourcePrefix('parties')(r) || mastersResourcePrefix('items')(r);

/** `rbac-matrix-masters-c.test.ts` — bank-accounts, tax-rates. */
export const isMastersBankAccountsOrTaxRatesRoute = (r: EnumeratedRoute): boolean =>
  mastersResourcePrefix('bank-accounts')(r) || mastersResourcePrefix('tax-rates')(r);

/** `rbac-matrix-masters-d.test.ts` — hsn-codes, expense-categories. */
export const isMastersHsnCodesOrExpenseCategoriesRoute = (r: EnumeratedRoute): boolean =>
  mastersResourcePrefix('hsn-codes')(r) || mastersResourcePrefix('expense-categories')(r);

/** The specialist features: one matrix file each, matched by the feature's own address prefix. */
const specialistPrefix = (prefix: string) => (r: EnumeratedRoute): boolean => r.url === `/api/v1/${prefix}` || r.url.startsWith(`/api/v1/${prefix}/`);
/** `rbac-matrix-fixed-assets.test.ts` — fixed assets. */
export const isFixedAssetsRoute = specialistPrefix('fixed-assets');
/** `rbac-matrix-loans.test.ts` — loans. */
export const isLoansRoute = specialistPrefix('loans');
/** `rbac-matrix-crm.test.ts` — sales leads. */
export const isCrmRoute = specialistPrefix('crm');
/** `rbac-matrix-notifications.test.ts` — the signed-in user's own alerts and choices (T-2601). */
export const isNotificationsRoute = (r: EnumeratedRoute): boolean => r.url.startsWith('/api/v1/notifications');

/** `rbac-matrix-files.test.ts` — the company file store (T-2601). */
export const isFilesRoute = (r: EnumeratedRoute): boolean => r.url === '/api/v1/files' || r.url.startsWith('/api/v1/files/');

/** `firm-tasks.test.ts` — the accounting firm's own tasks. */
export const isFirmTasksRoute = (r: EnumeratedRoute): boolean => r.url === '/api/v1/practice/tasks' || r.url.startsWith('/api/v1/practice/tasks/');

/** `rbac-matrix-partners.test.ts` — M44: partner onboarding, a partner's people and invitations, adding clients in bulk. */
export const isPartnerOnboardingRoute = (r: EnumeratedRoute): boolean =>
  r.url.startsWith('/api/v1/admin/partners') || r.url.startsWith('/api/v1/partners/:partnerId/') || r.url === '/api/v1/ca-firms/:firmId/clients/bulk';

/** `rbac-matrix-platform-staff.test.ts` — M45/M46: the platform's own staff, and support access with consent. */
export const isPlatformStaffOrSupportRoute = (r: EnumeratedRoute): boolean =>
  /^\/api\/v1\/platform\/(members|invitations|assignable-roles)(\/|$)/.test(r.url) || r.url.includes('/support-access');
/** `rbac-matrix-website-leads.test.ts` — T-5002, the public demo form and the platform list. */
export const isWebsiteLeadsRoute = (r: EnumeratedRoute): boolean => r.url.includes('/website-leads');

/** T-4901 - `rbac-matrix-tds-reads.test.ts` and `rbac-matrix-tds-writes.test.ts`, split for the same rate-limit reason. */
export const isTdsReadRoute = (r: EnumeratedRoute): boolean => r.url.startsWith('/api/v1/tds/') && r.method === 'GET';
export const isTdsWriteRoute = (r: EnumeratedRoute): boolean => r.url.startsWith('/api/v1/tds/') && r.method !== 'GET';

/** `rbac-matrix-books-transfer.test.ts` — T-2101..T-2104: whole books in and out. */
export const isBooksTransferRoute = (r: EnumeratedRoute): boolean => r.url.startsWith('/api/v1/imports/books') || r.url === '/api/v1/exports/books';

/** `rbac-matrix-sales-share.test.ts` — T-2702: sharing an invoice, and the customer's public side of it. */
export const isSalesShareRoute = (r: EnumeratedRoute): boolean =>
  r.url === '/api/v1/sales/invoices/:id/share' || r.url.startsWith('/api/v1/sales/invoices/:id/share/') || r.url.startsWith('/api/v1/public/shared-invoice/');

/** `rbac-matrix-year-end.test.ts` — T-2001..T-2003: the closing checklist, close, reopen and carry-forward. */
export const isYearEndRoute = (r: EnumeratedRoute): boolean => r.url.startsWith('/api/v1/accounting/financial-years');

/** `rbac-matrix-tax-papers.test.ts` — T-2004..T-2006: the ITR workbook, its two reports and the practice year-end board. */
export const isTaxPapersRoute = (r: EnumeratedRoute): boolean =>
  r.url.startsWith('/api/v1/reports/itr-pack') ||
  r.url.startsWith('/api/v1/reports/interest-charges-summary') ||
  r.url.startsWith('/api/v1/reports/statement-category-summary') ||
  r.url === '/api/v1/practice/year-end/status';

/** `rbac-matrix-billing-a.test.ts` (T-2201..T-2204): the seller's side, plans and subscriptions. */
export const isPlansAndSubscriptionsRoute = (r: EnumeratedRoute): boolean =>
  r.url.startsWith('/api/v1/admin/plans') || r.url.startsWith('/api/v1/admin/subscriptions');

/** `rbac-matrix-billing-b.test.ts` (T-2201..T-2204): bills, billing settings, and the customer's own billing pages. */
export const isBillingRoute = (r: EnumeratedRoute): boolean =>
  r.url === '/api/v1/me/entitlements' || ['/api/v1/admin/billing', '/api/v1/billing', '/api/v1/partner/billing'].some((prefix) => r.url.startsWith(prefix));

/** `rbac-matrix-planning.test.ts` — M20 approval rules, M21 budgets and cost centres. `rbac-matrix-company-groups.test.ts` — M25 group reports. */
export const isPlanningRoute = (r: EnumeratedRoute): boolean =>
  ['/api/v1/settings/approval-rules', '/api/v1/budgets', '/api/v1/masters/cost-centres'].some((base) => r.url === base || r.url.startsWith(`${base}/`));
export const isCompanyGroupsRoute = (r: EnumeratedRoute): boolean => r.url === '/api/v1/company-groups' || r.url.startsWith('/api/v1/company-groups/');

/** `rbac-matrix-assistant.test.ts` — M24, the helper every signed-in person may ask. */
export const isAssistantRoute = (r: EnumeratedRoute): boolean => r.url.startsWith('/api/v1/assistant/');

/**
 * Every partition, in one place — this array IS the coverage contract.
 * Adding a ninth matrix file means adding its predicate here too, or the
 * coverage test has no way to know about it.
 */
export const ALL_ROUTE_PARTITIONS: RoutePartition[] = [
  { name: 'tenancy-a (companies)', predicate: isTenancyCompaniesRoute },
  { name: 'tenancy-b (partners)', predicate: isTenancyPartnersRoute },
  { name: 'tenancy-c (ca-firms)', predicate: isTenancyCaFirmsRoute },
  { name: 'tenancy-d (memberships)', predicate: isTenancyMembershipsRoute },
  { name: 'rbac-module-a (permissions/roles)', predicate: isRbacModuleARoute },
  { name: 'rbac-module-b (role-assignments)', predicate: isRbacModuleBRoute },
  { name: 'auth (auth/events/sessions)', predicate: isAuthModuleRoute },
  { name: 'audit-health (audit/health)', predicate: isAuditHealthRoute },
  { name: 'notifications', predicate: isNotificationsRoute },
  { name: 'masters-a (ledger-groups/ledgers)', predicate: isMastersLedgerGroupsOrLedgersRoute },
  { name: 'masters-b (parties/items)', predicate: isMastersPartiesOrItemsRoute },
  { name: 'masters-c (bank-accounts/tax-rates)', predicate: isMastersBankAccountsOrTaxRatesRoute },
  { name: 'masters-d (hsn-codes/expense-categories)', predicate: isMastersHsnCodesOrExpenseCategoriesRoute },
  { name: 'partners (onboarding/people/bulk clients)', predicate: isPartnerOnboardingRoute },
  { name: 'platform staff and support access', predicate: isPlatformStaffOrSupportRoute },
  { name: 'billing-a (plans/subscriptions)', predicate: isPlansAndSubscriptionsRoute },
  { name: 'billing-b (bills/settings/own billing)', predicate: isBillingRoute },
  { name: 'fixed-assets', predicate: isFixedAssetsRoute },
  { name: 'loans', predicate: isLoansRoute },
  { name: 'crm', predicate: isCrmRoute },
  { name: 'files (company file store)', predicate: isFilesRoute },
  { name: 'firm-tasks (practice/tasks)', predicate: isFirmTasksRoute },
  { name: 'website-leads', predicate: isWebsiteLeadsRoute },
  { name: 'tds-reads', predicate: isTdsReadRoute },
  { name: 'tds-writes', predicate: isTdsWriteRoute },
  { name: 'books-transfer (imports/exports of whole books)', predicate: isBooksTransferRoute },
  { name: 'sales-share (share/public shared invoice)', predicate: isSalesShareRoute },
  { name: 'year-end (financial years)', predicate: isYearEndRoute },
  { name: 'tax-papers (ITR pack/reports/practice board)', predicate: isTaxPapersRoute },
  { name: 'planning (approval rules/budgets/cost centres)', predicate: isPlanningRoute },
  { name: 'company-groups (group reports)', predicate: isCompanyGroupsRoute },
  { name: 'assistant', predicate: isAssistantRoute },
];
