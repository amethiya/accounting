import type { PaperSize, ReviewPolicy } from '@books/shared';
import type { PoolClient } from 'pg';

export interface SettingsCtx {
  client: PoolClient;
  companyId: string;
  actor: { userId: string; ip?: string; requestId?: string };
}

/** The `company_settings` row, camel-cased. */
export interface SettingsRow {
  companyId: string;
  version: number;
  defaultLocale: string;
  taxInclusivePricing: boolean;
  roundOffEnabled: boolean;
  roundOffLedgerId: string | null;
  defaultPaymentTermsDays: number;
  reviewPolicy: ReviewPolicy;
  printPaperSize: PaperSize;
  printShowLogo: boolean;
  printShowBankDetails: boolean;
  printBankAccountId: string | null;
  printShowSignature: boolean;
  printSignatoryLabel: string | null;
  printTerms: string | null;
  printFooter: string | null;
  printWatermarkPendingReview: boolean;
  upiId: string | null;
  /** The stored jsonb; `designOf` in the service reads it. */
  printDesign: unknown;
  /** The stored jsonb; `resolveEntryRules` reads it. */
  entryRules: unknown;
  updatedAt: Date;
  updatedBy: string | null;
  updatedByName: string | null;
}

export interface OverrideRow {
  documentType: string;
  policy: Exclude<ReviewPolicy, 'auto'>;
}

export interface ToggleRow {
  featureKey: string;
  enabled: boolean;
}
