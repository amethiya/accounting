import type { CompanyFeatureKey } from '../settings/registry.js';
import type { LocaleCode } from '../users/index.js';

/** Languages the registry must carry copy for. Derived from `localeCode`, so adding a language breaks every entry until translated. */
export type FeatureLanguage = LocaleCode;
export const FEATURE_LANGUAGES: readonly FeatureLanguage[] = ['en', 'hi'] satisfies readonly FeatureLanguage[];

export type FeaturePortal = 'web' | 'admin';
export type FeatureKind = 'screen' | 'action' | 'report';
export type FeatureStatus = 'available' | 'planned';
export type FeatureMode = 'company' | 'practice' | 'any';

export type WebCategoryId =
  | 'home'
  | 'sales'
  | 'purchases'
  | 'expenses'
  | 'banking'
  | 'inventory'
  | 'accounting'
  | 'reports'
  | 'gst'
  | 'payroll'
  | 'practice'
  | 'settings'
  | 'help';
export type AdminCategoryId = 'overview' | 'customers' | 'commercial' | 'brand' | 'platform' | 'help';
export type FeatureCategoryId = WebCategoryId | AdminCategoryId;

export interface FeatureGuide {
  steps: string[];
  tips?: string[];
}

export interface FeatureText {
  title: string;
  description: string;
  synonyms: string[];
  keywords?: string[];
  guide?: FeatureGuide;
  /** Required in every language when `status` is `planned`. */
  plannedNote?: string;
}

export interface FeatureEntry {
  id: string;
  portal: FeaturePortal;
  kind: FeatureKind;
  category: FeatureCategoryId;
  status: FeatureStatus;
  route: string | null;
  aliasRoutes?: string[];
  mode: FeatureMode;
  /** Every permission key the route (and its ancestors) require. Copied from the route; never grants anything. */
  allOf: string[];
  /** Keys of which at least one is required (RequireAnyPermission). */
  anyOf?: string[];
  clientSideOnly?: boolean;
  featureGate?: CompanyFeatureKey;
  entitlementKey?: string;
  reportKey?: string;
  interimFeatureId?: string;
  related?: string[];
  suggested?: boolean;
  text: Record<FeatureLanguage, FeatureText>;
}

export interface RouteExclusion {
  path: string;
  reason: string;
}
