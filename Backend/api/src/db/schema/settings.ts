import { boolean, integer, jsonb, pgEnum, pgTable, primaryKey, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { users } from './identity.ts';
import { companies } from './tenancy.ts';

/**
 * T-0901 — company settings, review-policy overrides and feature toggles.
 * Typing/inference only; `0017_company_settings.sql` is the source of truth
 * (composite FKs to ledgers / bank_accounts, CHECKs, forced RLS, no DELETE
 * grant on company_settings). Never feed this file to `drizzle-kit generate`
 * for application.
 */
export const reviewPolicyEnum = pgEnum('review_policy', ['auto', 'practice', 'internal', 'none']);
export const printPaperSizeEnum = pgEnum('print_paper_size', ['a4', 'a5']);

export const companySettings = pgTable('company_settings', {
  companyId: uuid('company_id')
    .primaryKey()
    .references(() => companies.id, { onDelete: 'restrict' }),
  version: integer('version').notNull().default(1),
  defaultLocale: text('default_locale').notNull().default('en'),
  taxInclusivePricing: boolean('tax_inclusive_pricing').notNull().default(false),
  roundOffEnabled: boolean('round_off_enabled').notNull().default(true),
  roundOffLedgerId: uuid('round_off_ledger_id'),
  defaultPaymentTermsDays: smallint('default_payment_terms_days').notNull().default(0),
  reviewPolicy: reviewPolicyEnum('review_policy').notNull().default('auto'),
  printPaperSize: printPaperSizeEnum('print_paper_size').notNull().default('a4'),
  printShowLogo: boolean('print_show_logo').notNull().default(true),
  printShowBankDetails: boolean('print_show_bank_details').notNull().default(true),
  printBankAccountId: uuid('print_bank_account_id'),
  printShowSignature: boolean('print_show_signature').notNull().default(true),
  printSignatoryLabel: text('print_signatory_label'),
  printTerms: text('print_terms'),
  printFooter: text('print_footer'),
  printWatermarkPendingReview: boolean('print_watermark_pending_review').notNull().default(false),
  upiId: text('upi_id'),
  printDesign: jsonb('print_design'),
  entryRules: jsonb('entry_rules').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid('updated_by').references(() => users.id),
});

export const companyReviewPolicyOverrides = pgTable(
  'company_review_policy_overrides',
  {
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    documentType: text('document_type').notNull(),
    policy: reviewPolicyEnum('policy').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    updatedBy: uuid('updated_by').references(() => users.id),
  },
  (table) => [primaryKey({ columns: [table.companyId, table.documentType] })],
);

export const companyFeatureToggles = pgTable(
  'company_feature_toggles',
  {
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    featureKey: text('feature_key').notNull(),
    enabled: boolean('enabled').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    updatedBy: uuid('updated_by').references(() => users.id),
  },
  (table) => [primaryKey({ columns: [table.companyId, table.featureKey] })],
);
