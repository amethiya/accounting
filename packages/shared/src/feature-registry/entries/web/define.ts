import type { CompanyFeatureKey } from '../../../settings/registry.js';
import type { FeatureCategoryId, FeatureEntry, FeatureKind, FeatureMode, FeatureText } from '../../types.js';

export interface WebEntryInput {
  id: string;
  category: FeatureCategoryId;
  route: string;
  aliasRoutes?: string[];
  /** Defaults to `screen`. */
  kind?: FeatureKind;
  /** Defaults to `company`. */
  mode?: FeatureMode;
  allOf: string[];
  anyOf?: string[];
  /** Only for users of the client itself, never a firm working in its books. */
  clientSideOnly?: boolean;
  featureGate?: CompanyFeatureKey;
  suggested?: boolean;
  related?: string[];
  en: FeatureText;
  hi: FeatureText;
}

/** Builds an available web-portal entry; keeps the per-area files down to the content that differs. */
export function webEntry(input: WebEntryInput): FeatureEntry {
  const { en, hi, kind, mode, ...rest } = input;
  return {
    portal: 'web',
    status: 'available',
    kind: kind ?? 'screen',
    mode: mode ?? 'company',
    ...rest,
    text: { en, hi },
  };
}

export interface PlannedEntryInput {
  /** Full id, e.g. `web.reports.sales_register`. */
  id: string;
  category: FeatureCategoryId;
  reportKey?: string;
  allOf: string[];
  interimFeatureId?: string;
  related?: string[];
  en: FeatureText & { plannedNote: string };
  hi: FeatureText & { plannedNote: string };
}

/** Builds a coming-soon report entry: searchable, no route, points at what to use today (T-4103 D3). */
export function plannedReportEntry(input: PlannedEntryInput): FeatureEntry {
  const { en, hi, ...rest } = input;
  return {
    portal: 'web',
    status: 'planned',
    kind: 'report',
    mode: 'company',
    route: null,
    ...rest,
    text: { en, hi },
  };
}
