/**
 * T-2201: entitlement keys. A contract shared by the API and both portals, like permission keys: do not rename a key
 * once a plan can hold it. To sell a new feature separately, add it to PLAN_FEATURES, and either list the permission
 * modules it covers in `modules` (enforced on every route of those modules) or put `requiredFeature` on its routes.
 */
export interface PlanFeatureDefinition {
  key: string;
  /** Permission modules whose routes belong to this feature. Empty = routes opt in with `requiredFeature`. */
  modules: readonly string[];
  /** True when reading is the product itself (computed GST figures). Otherwise a plan without the feature still reads old data. */
  blocksReading: boolean;
  /** Web portal path prefixes that show the locked page. */
  paths: readonly string[];
  /** False while the feature is not built: the plan editor marks it "coming soon". */
  built: boolean;
  /** Built, but not held back by any plan yet: the switch in the plan editor changes nothing. */
  everyPlan?: true;
}

export const PLAN_FEATURES = [
  { key: 'feature.sales', modules: ['sales'], blocksReading: false, paths: ['/sales'], built: true },
  { key: 'feature.purchase', modules: ['purchase'], blocksReading: false, paths: ['/purchase'], built: true },
  { key: 'feature.expenses', modules: ['expenses'], blocksReading: false, paths: ['/expenses'], built: true },
  { key: 'feature.banking', modules: ['banking'], blocksReading: false, paths: ['/banking'], built: true },
  { key: 'feature.statement', modules: ['statement'], blocksReading: false, paths: ['/statement'], built: true },
  { key: 'feature.inventory', modules: ['inventory'], blocksReading: false, paths: ['/inventory'], built: true },
  { key: 'feature.gst_working', modules: ['gst', 'ewaybill', 'einvoice'], blocksReading: true, paths: ['/gst'], built: true },
  /** Posting into the books. A free client's accountant can prepare work but not post it (Q-PLAN-10 A). Checked in the one posting path. */
  { key: 'feature.posting', modules: [], blocksReading: false, paths: [], built: true },
  { key: 'feature.white_label', modules: ['branding'], blocksReading: false, paths: [], built: true },
  // The extras for larger businesses, sold in Gold (Q-PLAN-01).
  { key: 'feature.budgets', modules: ['budgets'], blocksReading: false, paths: ['/budgets'], built: true },
  { key: 'feature.approval_levels', modules: [], blocksReading: false, paths: ['/settings/approval-rules'], built: true },
  { key: 'feature.group_reports', modules: [], blocksReading: true, paths: ['/group-reports'], built: true },
  { key: 'feature.assistant', modules: [], blocksReading: true, paths: ['/ask'], built: true },
  { key: 'feature.custom_roles', modules: [], blocksReading: false, paths: [], built: true },
  { key: 'feature.itr_papers', modules: [], blocksReading: false, paths: [], built: false, everyPlan: true },
  { key: 'feature.einvoice', modules: [], blocksReading: false, paths: [], built: true, everyPlan: true },
] as const satisfies readonly PlanFeatureDefinition[];

export type PlanFeatureKey = (typeof PLAN_FEATURES)[number]['key'];
export const PLAN_FEATURE_KEYS = PLAN_FEATURES.map((f) => f.key) as [PlanFeatureKey, ...PlanFeatureKey[]];

/**
 * Limits. On a partner's plan, invoices and statement pages are one pool for all its clients, seats count every firm
 * user, and `limit.users` applies to each client separately. No value = no limit.
 */
export const PLAN_LIMITS = [
  /** Active client companies (Q-PLAN-03 A). */
  { key: 'limit.companies', audience: ['partner'], period: 'none' },
  /** Every user of the partner's firms, pending invitations included (Q-PLAN-11 A). */
  { key: 'limit.practice_seats', audience: ['partner'], period: 'none' },
  { key: 'limit.users', audience: ['partner', 'company'], period: 'none' },
  { key: 'limit.invoices_per_month', audience: ['partner', 'company'], period: 'month' },
  { key: 'limit.statement_pages_per_month', audience: ['partner', 'company'], period: 'month' },
] as const;

export type PlanLimitKey = (typeof PLAN_LIMITS)[number]['key'];
export const PLAN_LIMIT_KEYS = PLAN_LIMITS.map((l) => l.key) as [PlanLimitKey, ...PlanLimitKey[]];

/** Share of a limit at which the customer is warned (PRD 4.17). */
export const PLAN_LIMIT_WARNING_RATIO = 0.8;

const FEATURE_LIST: readonly PlanFeatureDefinition[] = PLAN_FEATURES;

export function planFeatureForModule(module: string): PlanFeatureDefinition | undefined {
  return FEATURE_LIST.find((f) => f.modules.includes(module));
}

export function planFeatureDefinition(key: string): PlanFeatureDefinition | undefined {
  return FEATURE_LIST.find((f) => f.key === key);
}

/** The plan feature a web page belongs to, or null when the page is part of every plan. */
export function planFeatureForPath(path: string): PlanFeatureKey | null {
  // GST setup drives the tax on every invoice, so it is part of every plan (as are its API routes).
  if (path === '/gst/settings') return null;
  const hit = FEATURE_LIST.find((f) => f.paths.some((p) => path === p || path.startsWith(`${p}/`)));
  return (hit?.key as PlanFeatureKey | undefined) ?? null;
}
