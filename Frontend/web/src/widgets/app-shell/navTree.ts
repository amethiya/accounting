import { PROFIT_FIGURE_KEYS, REVIEW_DOCUMENT_TYPES } from '@books/shared';
import type { CompanyFeatureKey } from '@books/shared';
import {
  BadgeIndianRupee,
  BarChart3,
  BookOpen,
  CalendarCheck,
  CalendarClock,
  FileCheck2,
  FolderOpen,
  HandCoins,
  FileSpreadsheet,
  Home,
  Hourglass,
  Inbox,
  LayoutDashboard,
  MessageCircleQuestion,
  Landmark,
  LayoutList,
  ListTodo,
  MailWarning,
  MessagesSquare,
  Package,
  Scissors,
  Send,
  Settings,
  Settings2,
  ShoppingBag,
  ShoppingCart,
  Signature,
  Users,
  Wallet,
  Truck,
  QrCode,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

/** Section ids double as `shell:nav.sections.<id>.label|description` translation keys (T-4004 D13). */
export type NavSectionId =
  | 'home'
  | 'sales'
  | 'purchases'
  | 'expenses'
  | 'banking'
  | 'outstanding'
  | 'inventory'
  | 'accounting'
  | 'reports'
  | 'gst'
  | 'tds'
  | 'practice'
  | 'payroll'
  | 'settings';

/** Leaf ids double as `shell:nav.items.<id>` translation keys. */
export type NavLeafId =
  | 'dashboard'
  | 'assistant'
  | 'approvals'
  | 'submissions'
  | 'requests'
  | 'files'
  | 'papers'
  | 'practicePapers'
  | 'signOffs'
  | 'practiceSignOffs'
  | 'practiceRequests'
  | 'practiceActivity'
  | 'invoices'
  | 'quotations'
  | 'proformas'
  | 'salesOrders'
  | 'challans'
  | 'creditNotes'
  | 'recurringInvoices'
  | 'agents'
  | 'customers'
  | 'bills'
  | 'purchaseOrders'
  | 'debitNotes'
  | 'suppliers'
  | 'expenses'
  | 'receiptsInbox'
  | 'recurringExpenses'
  | 'expenseCategories'
  | 'bankReceipts'
  | 'bankPayments'
  | 'contras'
  | 'cheques'
  | 'reconciliation'
  | 'bankStatements'
  | 'bankAccounts'
  | 'outstanding'
  | 'stock'
  | 'transfers'
  | 'adjustments'
  | 'godowns'
  | 'items'
  | 'vouchers'
  | 'dayBook'
  | 'ledgers'
  | 'trialBalance'
  | 'chartOfAccounts'
  | 'ledgerMasters'
  | 'taxRates'
  | 'hsnCodes'
  | 'yearEnd'
  | 'costCentres'
  | 'itemGroups'
  | 'stockCounts'
  | 'barcodes'
  | 'packing'
  | 'budgets'
  | 'importBooks'
  | 'importDocuments'
  | 'onlineSales'
  | 'exportBooks'
  | 'accountingSettings'
  | 'reports'
  | 'groupReports'
  | 'itrPack'
  | 'gstOverview'
  | 'gstGstr1'
  | 'gstGstr3b'
  | 'einvoices'
  | 'ewayBills'
  | 'gstAdvances'
  | 'gstHsnSummary'
  | 'gstGstr2b'
  | 'gstSettings'
  | 'tdsOverview'
  | 'tdsHeldBack'
  | 'tdsParties'
  | 'tdsSettings'
  | 'practiceOverview'
  | 'practiceClients'
  | 'practiceReview'
  | 'practiceGst'
  | 'practiceGstAnnual'
  | 'practiceYearEnd'
  | 'practiceFees'
  | 'practiceTasks'
  | 'practiceTeam'
  | 'practiceRoles'
  | 'fixedAssets'
  | 'loans'
  | 'smallSuppliers'
  | 'cashPlan'
  | 'notices'
  | 'practiceNotices'
  | 'leads'
  | 'payRuns'
  | 'employees'
  | 'projects'
  | 'procurement'
  | 'manufacturing'
  | 'batches'
  | 'jobWork'
  | 'marketYard'
  | 'shares'
  | 'tradingAccounts'
  | 'counter'
  | 'foreignCurrency'
  | 'settings';

/** A specialist feature, gated straight on its company switch (`GET /settings/document-defaults`). */
export type SpecialistGate = `module.${CompanyFeatureKey}`;

/**
 * A feature a company switches on or off. A leaf carrying one is shown only once the same query its
 * section layout reads says the feature is on; unknown or loading means hidden (fail closed, D3).
 */
export type NavFeatureGate =
  | 'sales.quotations'
  | 'sales.proformaInvoices'
  | 'sales.salesOrders'
  | 'sales.deliveryChallans'
  | 'sales.recurringInvoices'
  | 'sales.salesAgents'
  | 'purchase.purchaseOrders'
  | 'expenses.recurringExpenses'
  | 'inventory.enabled'
  | 'inventory.multiGodown'
  | SpecialistGate;

export interface NavLeaf {
  id: NavLeafId;
  path: string;
  icon?: LucideIcon;
  /** The key that must be held; `null` means always shown (Dashboard only). Missing or unknown resolves to hidden. */
  permission: string | null;
  /** Any one of these keys shows the leaf (replaces `permission`). */
  anyOf?: string[];
  /** At least one of these keys is needed as well as `permission` (Outstanding: the report keys alone open nothing without a sales or purchase view key). */
  alsoAnyOf?: readonly string[];
  /** Every one of these keys is needed as well as `permission` (profit-figure screens). */
  allOf?: readonly string[];
  /** Overrides the section's mode for this leaf (Home mixes `any` and `company` leaves). */
  mode?: 'company' | 'practice' | 'any';
  /** Only when the server would admit the caller as the client itself. Convenience only; the API answers 403. */
  clientSideOnly?: boolean;
  /** A live count beside the label. */
  badge?: 'reviewCount' | 'approvalCount' | 'lowStockCount' | 'followUpCount' | 'requestCount' | 'practiceRequestCount' | 'papersCount' | 'newPapersCount' | 'signOffCount';
  feature?: NavFeatureGate;
  /** Extra path prefixes that belong to this leaf (detail pages whose URL is not under `path`). Longest match wins. */
  matchPrefixes?: string[];
}

export interface NavSection {
  id: NavSectionId;
  icon: LucideIcon;
  mode: 'company' | 'practice' | 'any';
  /** Rendered as bare links at the top, without a group header (Home). */
  flat?: boolean;
  items: NavLeaf[];
}

/** One permission key per module that has an available, reviewable document type (T-1103 D1/D2). */
function reviewModulePermissions(action: 'create' | 'approve'): string[] {
  const modules = new Set<string>();
  for (const type of REVIEW_DOCUMENT_TYPES) {
    if (type.available && type.reviewable) modules.add(type.module);
  }
  return [...modules].map((module) => `${module}.${action}`);
}

/** The keys that open My submissions / Approvals (nav leaf and route use the same list). */
export const SUBMISSION_PERMISSIONS = reviewModulePermissions('create');
export const APPROVAL_PERMISSIONS = reviewModulePermissions('approve');

/**
 * The navigation tree, grouped by the job a person is doing (T-4004 D1/D2), with each master placed
 * inside the job it serves. Data only: labels are translation keys, never text. Visibility lives in
 * `useVisibleNav()`; nothing here renders unconditionally except Dashboard.
 *
 * Ledgers and Trial balance need `reports.view` plus the profit-figure keys (as the route and the
 * Accounting tabs already do), so an operator never sees a profit figure; the ticket text said `accounting.view`, which would offer a
 * leaf the role cannot open.
 */
export const NAV_SECTIONS: NavSection[] = [
  {
    id: 'home',
    icon: Home,
    mode: 'any',
    flat: true,
    items: [
      { id: 'dashboard', path: '/', icon: LayoutDashboard, permission: null, mode: 'any' },
      { id: 'assistant', path: '/ask', icon: MessageCircleQuestion, permission: null, mode: 'any' },
      {
        id: 'approvals',
        path: '/approvals',
        icon: FileCheck2,
        permission: APPROVAL_PERMISSIONS[0] ?? '',
        anyOf: APPROVAL_PERMISSIONS,
        mode: 'company',
        badge: 'approvalCount',
      },
      {
        id: 'submissions',
        path: '/submissions',
        icon: Send,
        permission: SUBMISSION_PERMISSIONS[0] ?? '',
        anyOf: SUBMISSION_PERMISSIONS,
        mode: 'company',
      },
      { id: 'requests', path: '/requests', icon: MessagesSquare, permission: 'tasks.view', mode: 'company', badge: 'requestCount' },
      { id: 'papers', path: '/papers', icon: Inbox, permission: 'portal.view', mode: 'company', badge: 'papersCount' },
      { id: 'signOffs', path: '/sign-offs', icon: Signature, permission: 'portal.edit', mode: 'company', badge: 'signOffCount' },
      { id: 'files', path: '/files', icon: FolderOpen, permission: 'accounting.view', mode: 'company' },
    ],
  },
  {
    id: 'sales',
    icon: ShoppingCart,
    mode: 'company',
    items: [
      { id: 'invoices', path: '/sales/invoices', permission: 'sales.view' },
      { id: 'quotations', path: '/sales/quotations', permission: 'sales.view', feature: 'sales.quotations' },
      { id: 'proformas', path: '/sales/proformas', permission: 'sales.view', feature: 'sales.proformaInvoices' },
      { id: 'salesOrders', path: '/sales/orders', permission: 'sales.view', feature: 'sales.salesOrders' },
      { id: 'challans', path: '/sales/challans', permission: 'sales.view', feature: 'sales.deliveryChallans' },
      { id: 'creditNotes', path: '/sales/credit-notes', permission: 'sales.view' },
      { id: 'recurringInvoices', path: '/sales/recurring', permission: 'sales.view', feature: 'sales.recurringInvoices' },
      { id: 'agents', path: '/sales/agents', permission: 'sales.view', feature: 'sales.salesAgents' },
      { id: 'onlineSales', path: '/online-sales', permission: 'imports.view' },
      { id: 'counter', path: '/pos/counter', permission: 'pos.view', feature: 'module.pos', matchPrefixes: ['/pos'] },
      { id: 'leads', path: '/leads/board', permission: 'crm.view', feature: 'module.crm', matchPrefixes: ['/leads'] },
      { id: 'marketYard', path: '/market-yard/lots', permission: 'sales.view', feature: 'module.market_yard', matchPrefixes: ['/market-yard'] },
      { id: 'projects', path: '/projects/list', permission: 'projects.view', feature: 'module.projects', matchPrefixes: ['/projects'] },
      { id: 'customers', path: '/masters/customers', permission: 'masters.view' },
    ],
  },
  {
    id: 'purchases',
    icon: ShoppingBag,
    mode: 'company',
    items: [
      { id: 'bills', path: '/purchase/bills', permission: 'purchase.view' },
      { id: 'purchaseOrders', path: '/purchase/orders', permission: 'purchase.view', feature: 'purchase.purchaseOrders' },
      { id: 'procurement', path: '/procurement/requests', permission: 'procurement.view', feature: 'module.procurement', matchPrefixes: ['/procurement'] },
      { id: 'debitNotes', path: '/purchase/debit-notes', permission: 'purchase.view' },
      { id: 'smallSuppliers', path: '/purchase/small-suppliers', permission: 'purchase.view' },
      { id: 'suppliers', path: '/masters/suppliers', permission: 'masters.view' },
    ],
  },
  {
    id: 'expenses',
    icon: Wallet,
    mode: 'company',
    items: [
      { id: 'expenses', path: '/expenses/list', permission: 'expenses.view', matchPrefixes: ['/expenses'] },
      { id: 'receiptsInbox', path: '/expenses/receipts', permission: 'expenses.view' },
      { id: 'recurringExpenses', path: '/expenses/recurring', permission: 'expenses.view', feature: 'expenses.recurringExpenses' },
      { id: 'expenseCategories', path: '/masters/expense-categories', permission: 'masters.view' },
    ],
  },
  {
    id: 'banking',
    icon: Landmark,
    mode: 'company',
    items: [
      { id: 'bankReceipts', path: '/banking/receipts', permission: 'banking.view' },
      { id: 'bankPayments', path: '/banking/payments', permission: 'banking.view' },
      { id: 'contras', path: '/banking/contras', permission: 'banking.view' },
      { id: 'cheques', path: '/banking/cheques', permission: 'banking.view' },
      { id: 'reconciliation', path: '/banking/reconciliation', permission: 'banking.view' },
      { id: 'cashPlan', path: '/banking/cash-plan', permission: 'banking.view' },
      { id: 'bankStatements', path: '/statement', permission: 'statement.view' },
      { id: 'bankAccounts', path: '/masters/bank-accounts', permission: 'masters.view' },
      { id: 'loans', path: '/loans/list', permission: 'loans.view', feature: 'module.loans', matchPrefixes: ['/loans'] },
    ],
  },
  {
    id: 'outstanding',
    icon: Hourglass,
    mode: 'company',
    items: [{ id: 'outstanding', path: '/outstanding', permission: 'reports.view', alsoAnyOf: ['sales.view', 'purchase.view'], badge: 'followUpCount' }],
  },
  {
    id: 'inventory',
    icon: Package,
    mode: 'company',
    items: [
      { id: 'stock', path: '/inventory/stock', permission: 'inventory.view', badge: 'lowStockCount', feature: 'inventory.enabled' },
      { id: 'transfers', path: '/inventory/transfers', permission: 'inventory.view', feature: 'inventory.multiGodown' },
      { id: 'adjustments', path: '/inventory/adjustments', permission: 'inventory.view', feature: 'inventory.enabled' },
      { id: 'batches', path: '/inventory/batches', permission: 'inventory.view', feature: 'module.stock_batches' },
      { id: 'stockCounts', path: '/inventory/counts', permission: 'inventory.view', feature: 'inventory.enabled' },
      { id: 'barcodes', path: '/inventory/barcodes', permission: 'inventory.view', feature: 'module.barcodes' },
      { id: 'packing', path: '/inventory/packing', permission: 'inventory.view', feature: 'module.packing_material' },
      { id: 'manufacturing', path: '/manufacturing/orders', permission: 'manufacturing.view', feature: 'module.manufacturing', matchPrefixes: ['/manufacturing'] },
      { id: 'jobWork', path: '/job-work/orders', permission: 'manufacturing.view', feature: 'module.job_work', matchPrefixes: ['/job-work'] },
      { id: 'godowns', path: '/inventory/godowns', permission: 'inventory.view', feature: 'inventory.multiGodown' },
      { id: 'items', path: '/masters/items', permission: 'masters.view', matchPrefixes: ['/inventory/items'] },
      { id: 'itemGroups', path: '/masters/item-groups', permission: 'masters.view' },
    ],
  },
  {
    id: 'payroll',
    icon: Wallet,
    mode: 'company',
    items: [
      { id: 'payRuns', path: '/payroll/runs', permission: 'payroll.view', feature: 'module.payroll', matchPrefixes: ['/payroll/runs', '/payroll/slips', '/payroll/report', '/payroll/settings'] },
      { id: 'employees', path: '/payroll/employees', permission: 'payroll.view', feature: 'module.payroll' },
    ],
  },
  {
    id: 'accounting',
    icon: BookOpen,
    mode: 'company',
    items: [
      { id: 'vouchers', path: '/accounting/vouchers', permission: 'accounting.view' },
      { id: 'dayBook', path: '/accounting/day-book', permission: 'reports.view' },
      { id: 'ledgers', path: '/accounting/ledgers', permission: 'reports.view', allOf: PROFIT_FIGURE_KEYS },
      { id: 'trialBalance', path: '/accounting/trial-balance', permission: 'reports.view', allOf: PROFIT_FIGURE_KEYS },
      { id: 'tradingAccounts', path: '/trading-accounts/report', permission: 'reports.view', allOf: PROFIT_FIGURE_KEYS, feature: 'module.trading_accounts', matchPrefixes: ['/trading-accounts'] },
      { id: 'shares', path: '/shares/holdings', permission: 'accounting.view', feature: 'module.share_accounts', matchPrefixes: ['/shares'] },
      { id: 'budgets', path: '/budgets', permission: 'budgets.view' },
      { id: 'chartOfAccounts', path: '/masters/ledger-groups', permission: 'masters.view' },
      { id: 'ledgerMasters', path: '/masters/ledgers', permission: 'masters.view' },
      { id: 'fixedAssets', path: '/fixed-assets/register', permission: 'fixedassets.view', feature: 'module.fixed_assets', matchPrefixes: ['/fixed-assets'] },
      { id: 'taxRates', path: '/masters/tax-rates', permission: 'masters.view' },
      { id: 'hsnCodes', path: '/masters/hsn-codes', permission: 'masters.view' },
      { id: 'yearEnd', path: '/accounting/year-end', icon: CalendarCheck, permission: 'accounting.view' },
      { id: 'costCentres', path: '/masters/cost-centres', permission: 'masters.view' },
      { id: 'importDocuments', path: '/import-documents', permission: 'imports.view' },
      { id: 'importBooks', path: '/import-books', permission: 'imports.view' },
      { id: 'exportBooks', path: '/export-books', permission: 'exports.export' },
      { id: 'accountingSettings', path: '/accounting/settings', permission: 'accounting.view' },
      { id: 'foreignCurrency', path: '/multicurrency/documents', permission: 'multicurrency.view', feature: 'module.multi_currency', matchPrefixes: ['/multicurrency'] },
    ],
  },
  {
    id: 'reports',
    icon: BarChart3,
    mode: 'company',
    items: [
      { id: 'reports', path: '/reports', permission: 'reports.view' },
      { id: 'groupReports', path: '/group-reports', permission: 'reports.view', allOf: PROFIT_FIGURE_KEYS },
      { id: 'itrPack', path: '/reports/itr-pack', icon: FileSpreadsheet, permission: 'reports.export', allOf: PROFIT_FIGURE_KEYS },
    ],
  },
  {
    id: 'gst',
    icon: BadgeIndianRupee,
    mode: 'company',
    items: [
      { id: 'gstOverview', path: '/gst', permission: 'gst.view' },
      { id: 'gstGstr1', path: '/gst/gstr1', permission: 'gst.view' },
      { id: 'gstGstr3b', path: '/gst/gstr3b', permission: 'gst.view' },
      { id: 'einvoices', path: '/gst/einvoices', icon: QrCode, permission: 'einvoice.view' },
      { id: 'ewayBills', path: '/gst/eway-bills', icon: Truck, permission: 'ewaybill.view' },
      { id: 'gstAdvances', path: '/gst/advances', icon: HandCoins, permission: 'gst.view' },
      { id: 'gstHsnSummary', path: '/gst/hsn-summary', permission: 'gst.view' },
      { id: 'gstGstr2b', path: '/gst/gstr2b', permission: 'gst.view' },
      { id: 'notices', path: '/notices', icon: MailWarning, permission: 'gst.view' },
      { id: 'gstSettings', path: '/gst/settings', icon: Settings2, permission: 'gst.view' },
    ],
  },
  {
    id: 'tds',
    icon: Scissors,
    mode: 'company',
    items: [
      { id: 'tdsOverview', path: '/tds', permission: 'tds.view' },
      { id: 'tdsHeldBack', path: '/tds/held-back', permission: 'tds.view' },
      { id: 'tdsParties', path: '/tds/parties', permission: 'tds.view' },
      { id: 'tdsSettings', path: '/tds/settings', icon: Settings2, permission: 'tds.view' },
    ],
  },
  {
    id: 'practice',
    icon: Users,
    mode: 'practice',
    items: [
      { id: 'practiceOverview', path: '/practice/overview', icon: LayoutList, permission: 'company.view', matchPrefixes: ['/practice/statements'] },
      { id: 'practiceClients', path: '/practice/clients', permission: 'company.view' },
      { id: 'practicePapers', path: '/practice/papers', icon: Inbox, permission: 'portal.view', badge: 'newPapersCount' },
      { id: 'practiceSignOffs', path: '/practice/sign-offs', icon: Signature, permission: 'portal.edit' },
      { id: 'practiceReview', path: '/practice/review', permission: 'company.view', badge: 'reviewCount' },
      { id: 'practiceGst', path: '/practice/gst', icon: BadgeIndianRupee, permission: 'company.view' },
      { id: 'practiceNotices', path: '/practice/notices', icon: MailWarning, permission: 'gst.view' },
      { id: 'practiceGstAnnual', path: '/practice/gst-annual', icon: CalendarClock, permission: 'company.view' },
      { id: 'practiceRequests', path: '/practice/requests', icon: MessagesSquare, permission: 'tasks.view', badge: 'practiceRequestCount' },
      { id: 'practiceYearEnd', path: '/practice/year-end', icon: CalendarCheck, permission: 'company.view' },
      { id: 'practiceTasks', path: '/practice/tasks', icon: ListTodo, permission: 'tasks.view' },
      { id: 'practiceFees', path: '/practice/fees', icon: HandCoins, permission: 'settings.view' },
      { id: 'practiceTeam', path: '/practice/team', permission: 'users.view' },
      { id: 'practiceRoles', path: '/practice/roles', permission: 'roles.view' },
      { id: 'practiceActivity', path: '/practice/activity', permission: 'audit.view' },
    ],
  },
  {
    id: 'settings',
    icon: Settings,
    mode: 'company',
    items: [
      {
        id: 'settings',
        path: '/settings',
        permission: 'settings.view',
        anyOf: ['settings.view', 'users.view', 'company.view'],
      },
    ],
  },
];

/**
 * What a customer of an accountant finds in the menu (`hasPortalLook`): sending papers, simple sales, purchases and stock,
 * and reports. The other pages their role can open stay reachable by a link or by search; they are only not offered.
 */
export const PORTAL_LEAVES: ReadonlySet<NavLeafId> = new Set<NavLeafId>([
  'dashboard',
  'papers',
  'signOffs',
  'submissions',
  'requests',
  'invoices',
  'customers',
  'bills',
  'suppliers',
  'expenses',
  'outstanding',
  'stock',
  'items',
  'reports',
]);

/** A section defined with one leaf (Reports, GST, Settings) renders as a direct link, not a group. */
export function isDirectSection(id: NavSectionId): boolean {
  return NAV_SECTIONS.find((section) => section.id === id)?.items.length === 1;
}

export interface NavMatch {
  section: NavSection;
  leaf: NavLeaf;
  /** The part of the path after the matched prefix, e.g. `/new` or `/INV-1`. */
  rest: string;
}

function prefixMatches(pathname: string, prefix: string): boolean {
  if (prefix === '/') return pathname === '/';
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** The leaf a URL belongs to: the longest matching path prefix across the whole tree (T-4004 D6). */
export function matchNavLeaf(pathname: string, sections: NavSection[] = NAV_SECTIONS): NavMatch | null {
  let best: { section: NavSection; leaf: NavLeaf; length: number; prefix: string } | null = null;
  for (const section of sections) {
    for (const leaf of section.items) {
      for (const prefix of [leaf.path, ...(leaf.matchPrefixes ?? [])]) {
        if (!prefixMatches(pathname, prefix)) continue;
        if (!best || prefix.length > best.length) best = { section, leaf, length: prefix.length, prefix };
      }
    }
  }
  if (!best) return null;
  return { section: best.section, leaf: best.leaf, rest: best.prefix === '/' ? pathname : pathname.slice(best.prefix.length) };
}
