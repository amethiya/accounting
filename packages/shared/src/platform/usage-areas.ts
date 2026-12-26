/**
 * M46: the parts of the app the platform counts use of. Each API address belongs to at most one part; an address that no
 * rule names (sign-in, notifications, live events) is not counted.
 */
export const USAGE_AREAS = [
  'dashboard', 'client_overview', 'client_requests', 'firm_tasks', 'review', 'year_end', 'statements', 'sales', 'purchases', 'expenses', 'banking', 'payment_follow_up', 'accounting',
  'masters', 'inventory', 'gst', 'tds', 'reports', 'files', 'import_export', 'client_portal', 'budgets', 'group_reports', 'assistant', 'fixed_assets', 'loans', 'leads', 'payroll',
  'projects', 'procurement', 'manufacturing', 'shop_billing', 'foreign_currency', 'shares', 'market_yard', 'team', 'settings',
] as const;
export type UsageArea = (typeof USAGE_AREAS)[number];

/** Path beginnings after `/api/v1/`, first match wins. `*` stands for one path part (an id). */
const RULES: readonly (readonly [string, UsageArea, 'saves only'?])[] = [
  ['dashboard', 'dashboard'],
  ['practice/tasks', 'firm_tasks'],
  ['practice/client-requests', 'client_requests'],
  ['client-requests', 'client_requests'],
  ['practice/review-queue', 'review'],
  ['practice/review-settings', 'review'],
  ['review', 'review'],
  ['practice/year-end', 'year_end'],
  ['accounting/financial-years', 'year_end'],
  ['reports/itr-pack', 'year_end'],
  ['practice/gst', 'gst'],
  // The menu's paper counts ask for these every minute, so reading them is not use.
  ['practice/portal', 'client_portal', 'saves only'],
  ['practice', 'client_overview'],
  ['ca-firms/*/clients', 'client_overview'],
  ['ca-firms/*/members', 'team'],
  ['ca-firms/*/invitations', 'team'],
  ['companies/*/members', 'team'],
  ['companies/*/invitations', 'team'],
  ['companies/*/access', 'team'],
  ['client-portal', 'client_portal'],
  ['portal', 'client_portal', 'saves only'],
  ['statement', 'statements'],
  ['sales', 'sales'],
  ['purchase', 'purchases'],
  ['expenses', 'expenses'],
  ['banking', 'banking'],
  ['payment-tracking', 'payment_follow_up'],
  ['accounting', 'accounting'],
  ['masters', 'masters'],
  ['inventory', 'inventory'],
  ['gst', 'gst'],
  ['tds', 'tds'],
  ['reports', 'reports'],
  ['files', 'files'],
  ['imports', 'import_export'],
  ['exports', 'import_export'],
  ['budgets', 'budgets'],
  ['company-groups', 'group_reports'],
  ['assistant', 'assistant'],
  // Asking for an answer that is not ready yet repeats every few seconds, so reading is not use.
  ['ai', 'assistant', 'saves only'],
  ['fixed-assets', 'fixed_assets'],
  ['loans', 'loans'],
  ['crm', 'leads'],
  ['payroll', 'payroll'],
  ['projects', 'projects'],
  ['procurement', 'procurement'],
  ['manufacturing', 'manufacturing'],
  ['pos', 'shop_billing'],
  ['multicurrency', 'foreign_currency'],
  ['shares', 'shares'],
  ['market-yard', 'market_yard'],
  ['trading-accounts', 'reports'],
  ['settings', 'settings'],
];
const COMPILED = RULES.map(([prefix, area, only]) => ({ parts: prefix.split('/'), area, savesOnly: only !== undefined }));

/** Other screens read these for their pickers and defaults, so only saving counts as using them. */
const COUNTS_ONLY_SAVES: ReadonlySet<UsageArea> = new Set(['masters', 'settings']);

/** The part of the app an API route belongs to, or null when it is not counted. `route` is the pattern or the path, without the query. */
export function usageAreaOf(route: string, method: string): UsageArea | null {
  const parts = route.replace(/^\/api\/v1\//, '').split('/');
  const rule = COMPILED.find((r) => r.parts.every((part, i) => (part === '*' ? parts[i] !== undefined && parts[i] !== '' : part === parts[i])));
  if (!rule) return null;
  return (rule.savesOnly || COUNTS_ONLY_SAVES.has(rule.area)) && (method === 'GET' || method === 'HEAD') ? null : rule.area;
}
