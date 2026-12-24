/**
 * The permission key space and the 17 system roles (HANDOFF §5.2, §5.3).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * Reconciled against PRD §2.4 (v1.2) by T-0602. Every grant line below names
 * its source: `§2.4 <row>` for a cell of the matrix, or `§2.2 derived` for a
 * module §2.4 has no row for (accounting, masters, expenses, imports,
 * exports, tasks), traced to PRD §2.2 and marked for PO sign-off.
 *
 * The "S" (scoped) cells are either GRANTED, when an existing mechanism
 * already enforces their limit (containment, RLS, or the role lacking the keys
 * that would go further), or DEFERRED: not granted here, and recorded as data
 * in `DEFERRED_SCOPED_GRANTS` below, naming the module ticket that must build
 * the limit before it grants the key. Nothing in `DEFERRED_SCOPED_GRANTS` has
 * any runtime effect; it is a reviewed list each later ticket must close.
 *
 * This stays one file on purpose (HANDOFF §5.3: "encode that matrix as a seed
 * fixture, not scattered logic"). A changed product-owner answer to
 * Q-RBAC-01..04 is a follow-up edit to this file only.
 * ─────────────────────────────────────────────────────────────────────────────
 */
import { PROFIT_FIGURE_KEYS as SHARED_PROFIT_FIGURE_KEYS } from '@books/shared';


/** HANDOFF §5.2. Renaming any of these breaks the frontend contract. */
export const MODULES = [
  'company',
  'users',
  'roles',
  'masters',
  'sales',
  'purchase',
  'banking',
  'statement',
  'accounting',
  'inventory',
  'expenses',
  'gst',
  // T-4901 (M13): its own key (Q-ROLE-05 A).
  'tds',
  'einvoice',
  'ewaybill',
  'reports',
  /** The customer portal: papers a customer sends its accountant, and the logins the accountant gives out (`portal.share`). */
  'portal',
  'tasks',
  'imports',
  'exports',
  'plans',
  'branding',
  'audit',
  'settings',
  // Specialist features, each behind a company switch that is off by default.
  'fixedassets',
  'loans',
  'crm',
  'payroll',
  'projects',
  'procurement',
  'manufacturing',
  'pos',
  'multicurrency',
  // M21 (HANDOFF §5.2 amendment, Q-ROLE-05): kept last so earlier keys keep their order.
  'budgets',
] as const;

export type Module = (typeof MODULES)[number];

export const ACTIONS = [
  'view',
  'create',
  'edit',
  'delete',
  'approve',
  'export',
  'print',
  'share',
] as const;

export type Action = (typeof ACTIONS)[number];

export type PermissionKey = `${Module}.${Action}`;

/** Every valid combination — seeded exhaustively, as HANDOFF §5.2 requires. */
export function allPermissionKeys(): PermissionKey[] {
  return MODULES.flatMap((module) => ACTIONS.map((action) => `${module}.${action}` as PermissionKey));
}

export type ScopeType = 'platform' | 'partner' | 'ca_firm' | 'company';

export interface RoleDefinition {
  slug: string;
  name: string;
  scopeType: ScopeType;
  description: string;
}

/** The 16 system roles, seeded with `is_system = true`: clonable, not editable. */
export const SYSTEM_ROLES: RoleDefinition[] = [
  // Platform
  { slug: 'super-admin', name: 'Super Admin', scopeType: 'platform', description: 'Unrestricted access to the entire platform.' },
  { slug: 'platform-admin', name: 'Platform Admin', scopeType: 'platform', description: 'Runs the platform day to day, without billing or destructive operations.' },
  { slug: 'support-agent', name: 'Support Agent', scopeType: 'platform', description: 'Handles support tickets and user questions. No access to customer books without consent.' },
  { slug: 'billing-finance', name: 'Billing / Finance', scopeType: 'platform', description: 'Commercial data only: plans, subscriptions and platform billing. No access to customers\' accounting books.' },
  // Partner
  { slug: 'partner-admin', name: 'Partner Admin', scopeType: 'partner', description: 'Runs a white-label partner: their companies, users and branding.' },
  { slug: 'partner-staff', name: 'Partner Staff', scopeType: 'partner', description: 'Works inside a partner without administering it.' },
  // CA firm
  { slug: 'ca-owner', name: 'CA Owner', scopeType: 'ca_firm', description: 'Owns the CA firm and everything it can reach.' },
  { slug: 'ca-manager', name: 'CA Manager', scopeType: 'ca_firm', description: 'Runs client work and approves what staff produce.' },
  { slug: 'ca-staff', name: 'CA Staff / Accountant', scopeType: 'ca_firm', description: 'Does the accounting work for assigned clients.' },
  { slug: 'article-intern', name: 'Article / Intern', scopeType: 'ca_firm', description: 'Trainee: enters and submits for review, never deletes or exports.' },
  // Company
  { slug: 'business-owner', name: 'Business Owner', scopeType: 'company', description: 'Owns the company and everything in its books.' },
  { slug: 'accountant-manager', name: 'Accountant / Manager', scopeType: 'company', description: 'Keeps the books and runs the reports.' },
  { slug: 'sales-user', name: 'Sales User', scopeType: 'company', description: 'Sells: quotations, invoices and customers. No purchase, banking, GST or financial statements.' },
  { slug: 'store-user', name: 'Store / Inventory User', scopeType: 'company', description: 'Moves stock. No monetary screens.' },
  { slug: 'data-entry-operator', name: 'Data-Entry Operator', scopeType: 'company', description: 'Enters transactions. No delete, no export, no profit figures.' },
  { slug: 'portal-customer', name: 'Portal Customer', scopeType: 'company', description: 'A customer of an accountant: sends papers, keeps simple bills and stock, sees sales and reports.' },
  { slug: 'auditor', name: 'Auditor', scopeType: 'company', description: 'Reads and exports everything; changes nothing.' },
];

// ---------------------------------------------------------------- grammar

type Grant =
  /** Every action on every module. */
  | { kind: 'all' }
  /** Named actions across named modules. */
  | { kind: 'modules'; modules: readonly Module[]; actions: readonly Action[] }
  /** Named actions across every module. */
  | { kind: 'everyModule'; actions: readonly Action[] };

/** V P. */
const VIEW_PRINT: readonly Action[] = ['view', 'print'];
/** V C E P: enter and amend, never remove, approve, share or take data out (HANDOFF §5.3). */
const ENTRY: readonly Action[] = ['view', 'create', 'edit', 'print'];
/** R1: the "Y" cell of a capability row: V C E P S. */
const CAPABILITY: readonly Action[] = ['view', 'create', 'edit', 'print', 'share'];
const VIEW_EXPORT_PRINT: readonly Action[] = ['view', 'export', 'print'];
const VIEW_CREATE_EDIT: readonly Action[] = ['view', 'create', 'edit'];
const FULL: readonly Action[] = [...ACTIONS];

/** B = the books modules (T-0602 mapping rules). */
const BOOKS: readonly Module[] = [
  'masters',
  'sales',
  'purchase',
  'banking',
  'statement',
  'accounting',
  'inventory',
  'expenses',
  'gst',
  'tds',
  'einvoice',
  'ewaybill',
];

/** M46, Q-ROLE-11 A: what an approved support window adds for its 24 hours. Never part of a role; see `getRequestPermissions`. */
export const SUPPORT_VIEW_KEYS: readonly PermissionKey[] = [...BOOKS, 'reports' as const, 'audit' as const].map((module) => `${module}.view` as const);

/** What Article and Data-Entry Operator may enter: no GST, e-invoice or e-way bill. */
const ENTRY_BOOKS: readonly Module[] = ['masters', 'sales', 'purchase', 'banking', 'statement', 'accounting', 'inventory', 'expenses'];

/**
 * The specialist features. Kept out of `BOOKS` on purpose: that list also feeds the deferred-delete rows
 * below, and payroll holds salaries, so each role is granted these modules explicitly.
 */
const SPECIALIST: readonly Module[] = ['fixedassets', 'loans', 'crm', 'payroll', 'projects', 'procurement', 'manufacturing', 'pos', 'multicurrency'];
/** Everything except payroll, for roles that must not see salaries. */
const SPECIALIST_NO_PAYROLL: readonly Module[] = SPECIALIST.filter((m) => m !== 'payroll');

export const ROLE_GRANTS: Record<string, Grant[]> = {
  // ---- Platform -----------------------------------------------------------
  'super-admin': [{ kind: 'all' }],

  // §2.4 "—" on every books row, so no B / reports / imports / exports (R9).
  // Never a `delete` (#1, §2.2 "cannot … delete platform data"). plans S: view and assign, never price.
  'platform-admin': [
    { kind: 'modules', modules: ['company', 'users', 'roles', 'branding', 'settings', 'tasks'], actions: VIEW_CREATE_EDIT }, // §2.4 create companies / manage users & roles / branding / settings; §2.2 tasks
    { kind: 'modules', modules: ['plans'], actions: ['view', 'edit'] }, // §2.4 manage plans: S. T-2201: may give customers a plan; prices need `plans.create`, payments `plans.approve`
    { kind: 'modules', modules: ['audit'], actions: VIEW_EXPORT_PRINT }, // §2.4 view audit log: Y
  ],

  // Support's view of a customer's data needs the company's consent, so it is not a grant: SUPPORT_VIEW_KEYS below (M46, Q-ROLE-11).
  'support-agent': [
    { kind: 'modules', modules: ['company', 'users'], actions: ['view'] }, // §2.2 support: find the account
    { kind: 'modules', modules: ['tasks'], actions: VIEW_CREATE_EDIT }, // §2.2 support tickets
  ],

  // §2.2 "commercial data only — no access to customers' accounting books" (#9).
  'billing-finance': [
    { kind: 'modules', modules: ['plans'], actions: FULL }, // §2.4 manage plans: Y
    { kind: 'modules', modules: ['company'], actions: ['view'] }, // R5
  ],

  // ---- Partner ------------------------------------------------------------
  // R8: §2.4 "—" on every books row and reports. Partner admission into a company never reads books.
  'partner-admin': [
    { kind: 'modules', modules: ['company'], actions: VIEW_CREATE_EDIT }, // §2.4 create companies / company settings; no company.delete (§9.10)
    { kind: 'modules', modules: ['users'], actions: ['view', 'create', 'edit', 'delete'] }, // §2.4 manage users: Y
    { kind: 'modules', modules: ['roles'], actions: ['view', 'edit'] }, // §2.4 manage roles; no create/delete (clone UI deferred)
    { kind: 'modules', modules: ['branding'], actions: FULL }, // §2.4 branding: Y
    { kind: 'modules', modules: ['audit'], actions: ['view'] }, // §2.4 view audit log: S (own partner)
    { kind: 'modules', modules: ['tasks'], actions: ['view', 'create', 'edit', 'delete', 'print'] }, // §2.2 derived, unchanged
    { kind: 'modules', modules: ['plans'], actions: FULL }, // T-2201: its own plan and bills now, its plans for clients in M43; platform routes check the scope
  ],

  'partner-staff': [
    { kind: 'modules', modules: ['company'], actions: ['view', 'create'] }, // §2.4 create companies: Y
    { kind: 'modules', modules: ['tasks'], actions: ['view', 'create', 'edit', 'print'] }, // §2.2 derived, unchanged
    { kind: 'modules', modules: ['plans'], actions: ['view'] }, // T-2201
  ],

  // ---- CA firm ------------------------------------------------------------
  'ca-owner': [
    { kind: 'modules', modules: ['budgets'], actions: FULL }, // M21: only roles that already see profit figures
    { kind: 'modules', modules: BOOKS, actions: FULL }, // §2.4 capability rows + approve / delete / export: Y
    { kind: 'modules', modules: ['reports'], actions: VIEW_EXPORT_PRINT }, // §2.4 view financial reports / export: Y
    { kind: 'modules', modules: ['imports'], actions: VIEW_CREATE_EDIT }, // §2.2 derived: can enter books
    { kind: 'modules', modules: ['exports'], actions: ['view', 'create', 'export', 'print'] }, // §2.4 export: Y
    { kind: 'modules', modules: ['company'], actions: VIEW_CREATE_EDIT }, // §2.4 create companies / settings; company.create is also firm-wide reach (T-0601 D3)
    { kind: 'modules', modules: ['users', 'roles', 'tasks'], actions: FULL }, // §2.4 manage users & roles: Y; §2.2 tasks
    { kind: 'modules', modules: ['settings'], actions: VIEW_CREATE_EDIT }, // §2.4 company settings: Y
    { kind: 'modules', modules: ['audit'], actions: VIEW_EXPORT_PRINT }, // §2.4 view audit log: Y
    // No plans / branding (§2.4 "—"; "manages client subscriptions" lands with M26).
    { kind: 'modules', modules: SPECIALIST, actions: FULL }, // specialist features: same standing as the books
    { kind: 'modules', modules: ['portal'], actions: FULL }, // customer portal: papers, and `share` = give customers a login
  ],

  'ca-manager': [
    { kind: 'modules', modules: ['budgets'], actions: FULL }, // M21: only roles that already see profit figures
    { kind: 'modules', modules: BOOKS, actions: FULL }, // §2.4 capability rows + approve: Y
    { kind: 'modules', modules: ['reports'], actions: VIEW_EXPORT_PRINT }, // §2.4 reports / export: Y
    { kind: 'modules', modules: ['imports'], actions: VIEW_CREATE_EDIT }, // §2.2 derived
    { kind: 'modules', modules: ['exports'], actions: ['view', 'create', 'export', 'print'] }, // §2.4 export: Y
    { kind: 'modules', modules: ['company', 'users', 'roles', 'audit'], actions: ['view'] }, // §2.4 manage users & roles / audit: S (view)
    { kind: 'modules', modules: ['tasks'], actions: FULL }, // §2.2 derived, unchanged
    // No settings (§2.4 "—"; §2.2 "cannot change firm settings").
    { kind: 'modules', modules: SPECIALIST, actions: FULL }, // specialist features: same standing as the books
    { kind: 'modules', modules: ['portal'], actions: FULL }, // customer portal, logins included
  ],

  // Delete is deferred (Q-ROLE-09 A): see DEFERRED_SCOPED_GRANTS.
  'ca-staff': [
    { kind: 'modules', modules: ['budgets'], actions: ENTRY }, // M21: only roles that already see profit figures
    { kind: 'modules', modules: BOOKS, actions: [...CAPABILITY, 'export'] }, // §2.4 capability rows (V C E P S) + export: Y
    { kind: 'modules', modules: ['statement'], actions: ['approve'] }, // §2.4 group & post: Y (#3); nothing uses it until T-0803
    { kind: 'modules', modules: ['reports'], actions: VIEW_EXPORT_PRINT }, // §2.4 reports / export: Y
    { kind: 'modules', modules: ['imports'], actions: VIEW_CREATE_EDIT }, // §2.2 derived
    { kind: 'modules', modules: ['exports'], actions: ['view', 'create', 'export', 'print'] }, // §2.4 export: Y
    { kind: 'modules', modules: ['company'], actions: ['view'] }, // R5
    { kind: 'modules', modules: ['tasks'], actions: ENTRY }, // §2.2 derived, unchanged
    { kind: 'modules', modules: SPECIALIST_NO_PAYROLL, actions: [...CAPABILITY, 'export'] }, // specialist features: enter and export, never delete or approve
    { kind: 'modules', modules: ['payroll'], actions: ENTRY }, // prepares payroll; no export of salaries
    { kind: 'modules', modules: ['portal'], actions: ['view', 'create', 'edit', 'approve'] }, // customer portal: works through the papers; does not give out logins
  ],

  // R7: an "S" is submit-for-review only: entry keys, no share, delete, approve or export (Q-ROLE-08 A).
  'article-intern': [
    { kind: 'modules', modules: ENTRY_BOOKS, actions: ENTRY }, // §2.4 capability rows: S; §2.2 statement categorisation keeps statement.edit
    { kind: 'modules', modules: ['company'], actions: ['view'] }, // R5
    { kind: 'modules', modules: ['tasks'], actions: ENTRY }, // §2.2 derived, unchanged
    { kind: 'modules', modules: ['reports'], actions: ['view'] }, // Q-RPT-01 A: books reports only; the report access table withholds profit figures
    // gst / einvoice / ewaybill: none (§2.4 "—").
    { kind: 'modules', modules: ['fixedassets', 'loans', 'procurement'], actions: ENTRY }, // specialist features: entry only, no payroll
    { kind: 'modules', modules: ['portal'], actions: ['view', 'create'] }, // customer portal: reads the papers it enters from
  ],

  // ---- Company ------------------------------------------------------------
  'business-owner': [
    { kind: 'modules', modules: ['budgets'], actions: FULL }, // M21: only roles that already see profit figures
    { kind: 'modules', modules: BOOKS, actions: FULL }, // §2.4 capability rows + approve / delete / export: Y
    { kind: 'modules', modules: ['reports'], actions: VIEW_EXPORT_PRINT }, // §2.4 reports / export: Y
    { kind: 'modules', modules: ['imports'], actions: VIEW_CREATE_EDIT }, // §2.2 derived
    { kind: 'modules', modules: ['exports'], actions: ['view', 'create', 'export', 'print'] }, // §2.4 export: Y
    // company.create is §2.4 S: its limit is createCompany's containment, which still rejects company-scope callers until M45/M26 decide.
    { kind: 'modules', modules: ['company'], actions: VIEW_CREATE_EDIT }, // §2.4 create companies: S; company settings: Y
    { kind: 'modules', modules: ['users', 'roles', 'settings', 'tasks'], actions: FULL }, // §2.4 manage users & roles / settings: Y
    { kind: 'modules', modules: ['audit'], actions: VIEW_EXPORT_PRINT }, // §2.4 view audit log: Y
    { kind: 'modules', modules: SPECIALIST, actions: FULL }, // specialist features: same standing as the books
    { kind: 'modules', modules: ['portal'], actions: FULL }, // customer portal: sends papers to the accountant
  ],

  // §2.4 "—" on company settings and audit log.
  'accountant-manager': [
    { kind: 'modules', modules: ['budgets'], actions: FULL }, // M21: only roles that already see profit figures
    { kind: 'modules', modules: BOOKS, actions: FULL }, // §2.4 capability rows + approve / delete / export: Y
    { kind: 'modules', modules: ['reports'], actions: VIEW_EXPORT_PRINT }, // §2.4 reports / export: Y
    { kind: 'modules', modules: ['imports'], actions: VIEW_CREATE_EDIT }, // §2.2 derived
    { kind: 'modules', modules: ['exports'], actions: ['view', 'create', 'export', 'print'] }, // §2.4 export: Y
    { kind: 'modules', modules: ['company'], actions: ['view'] }, // R5
    { kind: 'modules', modules: ['tasks'], actions: FULL }, // §2.2 derived, unchanged
    { kind: 'modules', modules: SPECIALIST, actions: FULL }, // specialist features: same standing as the books
    { kind: 'modules', modules: ['portal'], actions: FULL }, // customer portal: sends papers to the accountant
  ],

  // Deferred: einvoice / ewaybill (own invoices only), receipts (Q-ROLE-10 A).
  'sales-user': [
    { kind: 'modules', modules: ['sales'], actions: [...CAPABILITY, 'export'] }, // §2.4 create invoice: Y; export: S (own module)
    { kind: 'modules', modules: ['masters', 'inventory'], actions: ['view'] }, // §2.4 inventory: S (view)
    { kind: 'modules', modules: ['reports'], actions: ['view', 'export'] }, // Q-RPT-01 A: sales and receivables reports only (report access table)
    { kind: 'modules', modules: ['company'], actions: ['view'] }, // R5
    { kind: 'modules', modules: ['tasks'], actions: VIEW_PRINT }, // §2.2 derived, unchanged
    { kind: 'modules', modules: ['crm'], actions: CAPABILITY }, // leads are sales work
    { kind: 'modules', modules: ['pos'], actions: ENTRY }, // runs the shop counter
  ],

  // Item editing runs through inventory.create/edit (T-1209: /inventory/items, rates hidden).
  'store-user': [
    { kind: 'modules', modules: ['inventory'], actions: [...ENTRY, 'export'] }, // §2.4 inventory: Y (V C E P); export: S, within its own module (#7)
    { kind: 'modules', modules: ['masters'], actions: ['view'] }, // §2.2 derived
    { kind: 'modules', modules: ['reports'], actions: ['view', 'export'] }, // Q-RPT-01 A: stock reports run on the inventory keys (report access table)
    { kind: 'modules', modules: ['company'], actions: ['view'] }, // R5
    { kind: 'modules', modules: ['manufacturing', 'procurement'], actions: ENTRY }, // moves stock; costs stay hidden (`canSeeCost`)
  ],

  // #48(a): "Add against party" is grouping (PRD §3.1 step 6, §3.2), so no statement.edit. 
  'data-entry-operator': [
    { kind: 'modules', modules: ['masters', 'sales', 'purchase', 'banking', 'expenses', 'accounting', 'inventory'], actions: ENTRY }, // §2.4 capability rows: S (#6); accounting §2.2 derived "enters vouchers"
    { kind: 'modules', modules: ['statement'], actions: ['view', 'create', 'print'] }, // §2.4 upload: Y; group & post: "—"
    { kind: 'modules', modules: ['reports'], actions: ['view'] }, // Q-RPT-01 A: books reports, no profit figures (report access table; no reports.export)
    { kind: 'modules', modules: ['company'], actions: ['view'] }, // R5
    { kind: 'modules', modules: ['tasks'], actions: VIEW_PRINT }, // §2.2 derived, unchanged
    { kind: 'modules', modules: ['pos', 'procurement', 'crm', 'projects', 'fixedassets', 'loans'], actions: ENTRY }, // specialist features: entry only, no payroll
    { kind: 'modules', modules: ['portal'], actions: ['view', 'create'] }, // customer portal: sends papers to the accountant
  ],

  // The customer portal. Everything entered is a draft for the accountant (review policy); no vouchers, banking, GST or settings.
  // `accounting.view` + `reports.export` is what shows a business its own profit (PROFIT_FIGURE_KEYS).
  'portal-customer': [
    { kind: 'modules', modules: ['portal'], actions: VIEW_CREATE_EDIT },
    { kind: 'modules', modules: ['sales'], actions: CAPABILITY },
    { kind: 'modules', modules: ['purchase', 'inventory'], actions: ENTRY },
    { kind: 'modules', modules: ['masters', 'expenses', 'tasks'], actions: VIEW_CREATE_EDIT },
    { kind: 'modules', modules: ['accounting', 'company'], actions: ['view'] },
    { kind: 'modules', modules: ['reports'], actions: ['view', 'export'] },
  ],

  // §2.4 export: Y (#4). Not books-editing, so no users, roles, plans, branding, settings or imports.
  auditor: [
    { kind: 'modules', modules: ['budgets'], actions: VIEW_EXPORT_PRINT }, // M21: only roles that already see profit figures
    { kind: 'modules', modules: BOOKS, actions: VIEW_EXPORT_PRINT }, // §2.4 read-only Y; export: Y
    { kind: 'modules', modules: ['reports', 'audit', 'exports'], actions: VIEW_EXPORT_PRINT }, // §2.4 reports / audit log / export: Y
    { kind: 'modules', modules: ['company'], actions: ['view'] }, // R5
    { kind: 'modules', modules: ['tasks'], actions: VIEW_PRINT }, // §2.2 derived, unchanged
    { kind: 'modules', modules: SPECIALIST, actions: VIEW_EXPORT_PRINT }, // specialist features: read-only
    { kind: 'modules', modules: ['portal'], actions: ['view'] }, // customer portal: sees what was sent
  ],
};

// ------------------------------------------------- deferred "S" cells (T-0602)

/**
 * A scoped (§2.4 "S") cell whose limit needs service code that does not exist
 * yet. The key is NOT granted. Each row names the module ticket that must
 * build the limit and then grant the key. No runtime effect: a reviewed list
 * each later ticket reads and closes.
 */
export interface DeferredScopedGrant {
  role: string;
  /** The keys withheld, or a plain description where the item is not a single `<module>.<action>` key. */
  keys: PermissionKey[] | string;
  /** The limit that must exist first. */
  limit: string;
  /** The ticket / module that owns building it. */
  owner: string;
}

/** Q-RPT-01 A (single source in @books/shared, so the web portal checks the same keys): holding both keys is what lets a caller see profit figures (HANDOFF 5.3). Operator and Article lack `reports.export`. */
export const PROFIT_FIGURE_KEYS: PermissionKey[] = [...SHARED_PROFIT_FIGURE_KEYS] as PermissionKey[];

const BOOKS_DELETE: PermissionKey[] = BOOKS.map((module) => `${module}.delete` as PermissionKey);

// M8 Banking (T-1601 D10): no key was added and none granted. Two former rows closed here:
//   - Sales User receipt against an invoice: the receipt route also accepts `sales.create` (Q-ROLE-10 A, T-1603 D11).
//   - Reconciliation actions need `banking.edit` AND `statement.approve` together (Q-BNK-01 A). Data-Entry Operator and
//     Article/Intern hold the first but not the second, so they enter receipts and payments and do not reconcile.
// CA Staff `banking.delete` stays deferred in the first row below (Q-ROLE-09 A).
export const DEFERRED_SCOPED_GRANTS: DeferredScopedGrant[] = [
  { role: 'ca-staff', keys: BOOKS_DELETE.filter((k) => k !== 'statement.delete'), limit: 'Void only their own unposted drafts (Q-ROLE-09 A)', owner: 'Each transactional module ticket: M3, M5, M6, M7, M8' },
  { role: 'ca-staff', keys: ['statement.delete'], limit: 'Void only their own unposted drafts (Q-ROLE-09 A); discard in the next Statement ticket', owner: 'Next Statement ticket' },
  { role: 'sales-user', keys: ['einvoice.view', 'einvoice.create', 'einvoice.print', 'ewaybill.view', 'ewaybill.create', 'ewaybill.print'], limit: 'Own invoices only; the APIs are excluded (X1-X3)', owner: 'M5' },
  { role: 'partner-admin', keys: ['settings.view', 'settings.edit'], limit: 'Partner-level settings only', owner: 'M4 / M27' },
  { role: 'platform-admin', keys: 'tax and HSN library', limit: 'Ownership is still open (#19, #37)', owner: 'M46' },
];

/** Expand a role's grants into the exact set of permission keys it holds. */
export function permissionsForRole(slug: string): PermissionKey[] {
  const grants = ROLE_GRANTS[slug];
  if (!grants) {
    throw new Error(`No permission grants defined for role "${slug}".`);
  }

  const keys = new Set<PermissionKey>();
  for (const grant of grants) {
    if (grant.kind === 'all') {
      for (const key of allPermissionKeys()) keys.add(key);
      continue;
    }
    const modules = grant.kind === 'everyModule' ? MODULES : grant.modules;
    for (const module of modules) {
      for (const action of grant.actions) {
        keys.add(`${module}.${action}` as PermissionKey);
      }
    }
  }
  return [...keys].sort();
}

/** Sanity check used by the seed and by tests: every role resolves, none is empty. */
export function assertMatrixIsComplete(): void {
  const missing = SYSTEM_ROLES.filter((role) => !ROLE_GRANTS[role.slug]).map((r) => r.slug);
  if (missing.length > 0) {
    throw new Error(`Roles without grants: ${missing.join(', ')}`);
  }
  const empty = SYSTEM_ROLES.filter((role) => permissionsForRole(role.slug).length === 0).map((r) => r.slug);
  if (empty.length > 0) {
    throw new Error(`Roles with no permissions: ${empty.join(', ')}`);
  }
}
