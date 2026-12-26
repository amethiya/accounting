import { resolveEntryRules } from '@books/shared';
import type { CompanyFeatureKey, DocumentDefaultsResponse } from '@books/shared';

/** The answer of `GET /settings/document-defaults` with these features switched on. */
export const featuresOn = (...keys: CompanyFeatureKey[]): DocumentDefaultsResponse => ({
  version: 1,
  defaultLocale: 'en',
  documentDefaults: { taxInclusivePricing: false, roundOff: { enabled: true, ledger: null }, defaultPaymentTermsDays: 30 },
  entryRules: resolveEntryRules({}),
  features: keys.map((key) => ({ key, enabled: true, isDefault: false })),
  watermarkPendingReview: true,
});
