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
/** `rbac-matrix-small-suppliers.test.ts` — paying small suppliers in time. */
export const isSmallSuppliersRoute = specialistPrefix('small-suppliers');
/** `rbac-matrix-notices.test.ts` — tax notices, and the firm's list of them. */
export const isNoticesRoute = (r: EnumeratedRoute): boolean => specialistPrefix('notices')(r) || specialistPrefix('practice/notices')(r);
/** `rbac-matrix-late-interest.test.ts` — the rates behind interest on late payments. */
export const isLateInterestRoute = specialistPrefix('late-interest');
/** `rbac-matrix-cash-plan.test.ts` — cash in the next 90 days. */
export const isCashPlanRoute = specialistPrefix('cash-plan');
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
/** `rbac-matrix-platform-admin.test.ts` — M46: customers, people, money and use in the admin portal. */
export const isPlatformAdminRoute = (r: EnumeratedRoute): boolean => /^\/api\/v1\/admin\/(home|firms|businesses|users|usage)(\/|$)/.test(r.url);
/** `rbac-matrix-website-leads.test.ts` — T-5002, the public demo form and the platform list. */
export const isWebsiteLeadsRoute = (r: EnumeratedRoute): boolean => r.url.includes('/website-leads');

/** T-4901 - `rbac-matrix-tds-reads.test.ts` and `rbac-matrix-tds-writes.test.ts`, split for the same rate-limit reason. */
export const isTdsReadRoute = (r: EnumeratedRoute): boolean => r.url.startsWith('/api/v1/tds/') && r.method === 'GET';
export const isTdsWriteRoute = (r: EnumeratedRoute): boolean => r.url.startsWith('/api/v1/tds/') && r.method !== 'GET';

/** `rbac-matrix-books-transfer.test.ts` — T-2101..T-2104: whole books in and out; K15: online shops. */
export const isBooksTransferRoute = (r: EnumeratedRoute): boolean => r.url.startsWith('/api/v1/imports/books') || r.url === '/api/v1/exports/books' || r.url.startsWith('/api/v1/online-sales/');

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
/** `rbac-matrix-payroll.test.ts` — payroll. */
export const isPayrollRoute = specialistPrefix('payroll');
/** `rbac-matrix-projects.test.ts` — job costing. */
export const isProjectsRoute = specialistPrefix('projects');
/** `rbac-matrix-procurement.test.ts` — procurement. */
export const isProcurementRoute = specialistPrefix('procurement');
/** `rbac-matrix-manufacturing.test.ts` — manufacturing, and job work, which shares its permissions. */
export const isManufacturingRoute = (r: EnumeratedRoute): boolean => specialistPrefix('manufacturing')(r) || specialistPrefix('job-work')(r);
/** `rbac-matrix-pos.test.ts` — shop billing. */
export const isPosRoute = specialistPrefix('pos');
/** `rbac-matrix-trading-accounts.test.ts` — a trading account for each line of business. */
export const isTradingAccountsRoute = specialistPrefix('trading-accounts');
/** `rbac-matrix-shares.test.ts` — share accounts. */
export const isSharesRoute = specialistPrefix('shares');
/** `rbac-matrix-market-yard.test.ts` — market yard. */
export const isMarketYardRoute = specialistPrefix('market-yard');

/** `rbac-matrix-billing-a.test.ts` (T-2201..T-2204): the seller's side, plans and subscriptions. */
export const isPlansAndSubscriptionsRoute = (r: EnumeratedRoute): boolean =>
  r.url.startsWith('/api/v1/admin/plans') || r.url.startsWith('/api/v1/admin/subscriptions');

/** `rbac-matrix-billing-b.test.ts` (T-2201..T-2204): bills, billing settings, and the customer's own billing pages. */
export const isBillingRoute = (r: EnumeratedRoute): boolean =>
  r.url === '/api/v1/me/entitlements' || ['/api/v1/admin/billing', '/api/v1/admin/referrals', '/api/v1/billing', '/api/v1/partner/billing'].some((prefix) => r.url.startsWith(prefix));

/** `rbac-matrix-planning.test.ts` — M20 approval rules, M21 budgets and cost centres. `rbac-matrix-company-groups.test.ts` — M25 group reports. */
export const isPlanningRoute = (r: EnumeratedRoute): boolean =>
  ['/api/v1/settings/approval-rules', '/api/v1/budgets', '/api/v1/masters/cost-centres', '/api/v1/masters/item-groups'].some((base) => r.url === base || r.url.startsWith(`${base}/`));
export const isCompanyGroupsRoute = (r: EnumeratedRoute): boolean => r.url === '/api/v1/company-groups' || r.url.startsWith('/api/v1/company-groups/');

/** `rbac-matrix-custom-roles.test.ts` — M48: a company's and a firm's own roles. The partner's list is in the partners partition. */
export const isCustomRolesRoute = (r: EnumeratedRoute): boolean => /^\/api\/v1\/(companies\/:id|ca-firms\/:firmId)\/roles(\/:roleId)?$/.test(r.url);

/** `rbac-matrix-assistant.test.ts` — M24, the helper every signed-in person may ask. */
export const isAssistantRoute = (r: EnumeratedRoute): boolean => r.url.startsWith('/api/v1/assistant/');

/**
 * The modules built before their matrix files were: one group and one file per module, matched on the module's own
 * address. A list entry covers that address and everything below it. The files are called `rbac-matrix-<name>.test.ts`.
 */
const under = (r: EnumeratedRoute, ...bases: string[]): boolean => bases.some((base) => r.url === `/api/v1${base}` || r.url.startsWith(`/api/v1${base}/`));
/** `rbac-matrix-own-account.test.ts`: the signed-in person's own profile and preferences. */
export const isOwnAccountRoute = (r: EnumeratedRoute): boolean => !isBillingRoute(r) && under(r, '/me');
/** `rbac-matrix-company-people.test.ts`: one company's profile, logo, people, invitations and who has access. */
export const isCompanyPeopleRoute = (r: EnumeratedRoute): boolean =>
  under(r, '/companies/:id/profile', '/companies/:id/logo', '/companies/:id/access', '/companies/:id/members', '/companies/:id/sign-ins', '/companies/:id/assignable-roles', '/companies/:id/invitations');
/** `rbac-matrix-firm-people.test.ts`: an accounting firm's clients, people and invitations. */
export const isFirmPeopleRoute = (r: EnumeratedRoute): boolean =>
  !isPartnerOnboardingRoute(r) && under(r, '/ca-firms/:firmId/clients', '/ca-firms/:firmId/members', '/ca-firms/:firmId/assignable-roles', '/ca-firms/:firmId/invitations', '/ca-firms/:firmId/sign-ins');
/** `rbac-matrix-audit-details.test.ts`: the audit log's filters, export and single entries. */
export const isAuditDetailsRoute = (r: EnumeratedRoute): boolean => !isAuditHealthRoute(r) && under(r, '/audit');
/** `rbac-matrix-statement.test.ts`: bank statement import and matching. */
export const isStatementRoute = (r: EnumeratedRoute): boolean => under(r, '/statement');
/** `rbac-matrix-accounting.test.ts`: vouchers, day book, ledgers and trial balance. */
export const isAccountingRoute = (r: EnumeratedRoute): boolean => !isYearEndRoute(r) && under(r, '/accounting');
/** `rbac-matrix-settings.test.ts`: company settings and number series. */
export const isSettingsRoute = (r: EnumeratedRoute): boolean => !isPlanningRoute(r) && under(r, '/settings');
/** `rbac-matrix-review.test.ts`: the review queue, in the company and across a firm's clients. */
export const isReviewRoute = (r: EnumeratedRoute): boolean => under(r, '/review', '/practice/review-queue', '/practice/review-settings');
/** `rbac-matrix-client-work.test.ts`: a firm's dashboard, client overview and requests, and the client's side of them. */
export const isClientWorkRoute = (r: EnumeratedRoute): boolean =>
  under(r, '/practice/dashboard', '/practice/client-requests', '/practice/clients', '/practice/gst', '/practice/fees', '/firm-fees', '/client-requests', '/client-portal');
/** `rbac-matrix-customer-portal.test.ts`: a customer's papers and the accountant's inbox, sizes and logins. */
export const isCustomerPortalRoute = (r: EnumeratedRoute): boolean => under(r, '/portal', '/practice/portal');
/** `rbac-matrix-sign-offs.test.ts`: figures a customer approves, and the address WhatsApp calls. */
export const isSignOffsRoute = (r: EnumeratedRoute): boolean => under(r, '/sign-offs', '/practice/sign-offs');
export const isWhatsAppRoute = (r: EnumeratedRoute): boolean => under(r, '/whatsapp');
/** `rbac-matrix-ai.test.ts`: help from an outside AI, and its settings in the admin portal. */
export const isAiRoute = (r: EnumeratedRoute): boolean => under(r, '/ai', '/admin/ai');
/** `rbac-matrix-inventory.test.ts`: godowns, stock, transfers and adjustments. */
export const isInventoryRoute = (r: EnumeratedRoute): boolean => under(r, '/inventory');
/** `rbac-matrix-sales.test.ts`: invoices, quotations, orders, challans, credit notes and recurring invoices. */
export const isSalesRoute = (r: EnumeratedRoute): boolean => !isSalesShareRoute(r) && under(r, '/sales');
/** `rbac-matrix-purchase.test.ts`: bills, orders, debit notes and uploaded documents. */
export const isPurchaseRoute = (r: EnumeratedRoute): boolean => under(r, '/purchase');
/** `rbac-matrix-expenses.test.ts`: expenses, claims and recurring expenses. */
export const isExpensesRoute = (r: EnumeratedRoute): boolean => under(r, '/expenses');
/** `rbac-matrix-banking.test.ts`: receipts, payments, contras, cheques and reconciliation. */
export const isBankingRoute = (r: EnumeratedRoute): boolean => under(r, '/banking');
/** `rbac-matrix-reports.test.ts`: every report except the tax papers. */
export const isReportsRoute = (r: EnumeratedRoute): boolean => !isTaxPapersRoute(r) && under(r, '/reports');
/** `rbac-matrix-payment-tracking.test.ts`: who owes what, reminders, and the dashboard. */
export const isPaymentTrackingRoute = (r: EnumeratedRoute): boolean => under(r, '/payment-tracking', '/dashboard');
/** `rbac-matrix-gst.test.ts`: GST settings, readiness, returns, matching, e-invoices and the GST company. */
export const isGstRoute = (r: EnumeratedRoute): boolean => under(r, '/gst', '/admin/gst-connection');
/** `rbac-matrix-platform-rules.test.ts`: the platform's own GST rules, unit codes, retention and analytics. */
export const isPlatformRulesRoute = (r: EnumeratedRoute): boolean => !isWebsiteLeadsRoute(r) && !isPlatformStaffOrSupportRoute(r) && under(r, '/platform');
/** `rbac-matrix-branding.test.ts`: brand settings and the public brand lookup. */
export const isBrandingRoute = (r: EnumeratedRoute): boolean => under(r, '/branding', '/public/brand', '/public/brands');
/** `rbac-matrix-multicurrency.test.ts` — foreign currency. */
export const isMulticurrencyRoute = specialistPrefix('multicurrency');

/**
 * Every partition, in one place — this array IS the coverage contract.
 * Adding a ninth matrix file means adding its predicate here too, or the
 * coverage test has no way to know about it.
 */
export const ALL_ROUTE_PARTITIONS: RoutePartition[] = [
  { name: 'tenancy-a (companies)', predicate: isTenancyCompaniesRoute },
  { name: 'tenancy-b (partners)', predicate: isTenancyPartnersRoute },
  { name: 'tenancy-c (ca-firms)', predicate: isTenancyCaFirmsRoute },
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
  { name: 'platform admin (firms/businesses/users/usage)', predicate: isPlatformAdminRoute },
  { name: 'billing-a (plans/subscriptions)', predicate: isPlansAndSubscriptionsRoute },
  { name: 'billing-b (bills/settings/own billing)', predicate: isBillingRoute },
  { name: 'fixed-assets', predicate: isFixedAssetsRoute },
  { name: 'loans', predicate: isLoansRoute },
  { name: 'trading-accounts', predicate: isTradingAccountsRoute },
  { name: 'shares', predicate: isSharesRoute },
  { name: 'market-yard', predicate: isMarketYardRoute },
  { name: 'small-suppliers', predicate: isSmallSuppliersRoute },
  { name: 'notices', predicate: isNoticesRoute },
  { name: 'late-interest', predicate: isLateInterestRoute },
  { name: 'cash-plan', predicate: isCashPlanRoute },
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
  { name: 'custom-roles', predicate: isCustomRolesRoute },
  { name: 'own-account', predicate: isOwnAccountRoute },
  { name: 'company-people', predicate: isCompanyPeopleRoute },
  { name: 'firm-people', predicate: isFirmPeopleRoute },
  { name: 'audit-details', predicate: isAuditDetailsRoute },
  { name: 'statement', predicate: isStatementRoute },
  { name: 'accounting', predicate: isAccountingRoute },
  { name: 'settings', predicate: isSettingsRoute },
  { name: 'review', predicate: isReviewRoute },
  { name: 'client-work', predicate: isClientWorkRoute },
  { name: 'customer-portal', predicate: isCustomerPortalRoute },
  { name: 'sign-offs', predicate: isSignOffsRoute },
  { name: 'whatsapp', predicate: isWhatsAppRoute },
  { name: 'ai', predicate: isAiRoute },
  { name: 'inventory', predicate: isInventoryRoute },
  { name: 'sales', predicate: isSalesRoute },
  { name: 'purchase', predicate: isPurchaseRoute },
  { name: 'expenses', predicate: isExpensesRoute },
  { name: 'banking', predicate: isBankingRoute },
  { name: 'reports', predicate: isReportsRoute },
  { name: 'payment-tracking', predicate: isPaymentTrackingRoute },
  { name: 'gst', predicate: isGstRoute },
  { name: 'platform-rules', predicate: isPlatformRulesRoute },
  { name: 'branding', predicate: isBrandingRoute },
  { name: 'payroll', predicate: isPayrollRoute },
  { name: 'projects', predicate: isProjectsRoute },
  { name: 'procurement', predicate: isProcurementRoute },
  { name: 'manufacturing', predicate: isManufacturingRoute },
  { name: 'pos', predicate: isPosRoute },
  { name: 'multicurrency', predicate: isMulticurrencyRoute },
];
