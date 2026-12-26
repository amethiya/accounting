import type { EntryRulesView, PrintDesign } from '@books/shared';
import type { PoolClient } from 'pg';

import type { OverrideRow, SettingsRow, ToggleRow } from './settings.types.js';

/**
 * Raw, parameterised SQL for the settings tables (T-0901). Business rules live
 * in the service. Every statement carries an explicit `company_id` (HANDOFF
 * §9.8) on top of forced RLS. The three tables are owned by this module only.
 */

interface SettingsDbRow {
  company_id: string;
  version: number;
  default_locale: string;
  tax_inclusive_pricing: boolean;
  round_off_enabled: boolean;
  round_off_ledger_id: string | null;
  default_payment_terms_days: number;
  review_policy: SettingsRow['reviewPolicy'];
  print_paper_size: SettingsRow['printPaperSize'];
  print_show_logo: boolean;
  print_show_bank_details: boolean;
  print_bank_account_id: string | null;
  print_show_signature: boolean;
  print_signatory_label: string | null;
  print_terms: string | null;
  print_footer: string | null;
  print_watermark_pending_review: boolean;
  upi_id: string | null;
  print_design: unknown;
  entry_rules: unknown;
  updated_at: Date;
  updated_by: string | null;
  updated_by_name: string | null;
}

function toSettings(r: SettingsDbRow): SettingsRow {
  return {
    companyId: r.company_id,
    version: r.version,
    defaultLocale: r.default_locale,
    taxInclusivePricing: r.tax_inclusive_pricing,
    roundOffEnabled: r.round_off_enabled,
    roundOffLedgerId: r.round_off_ledger_id,
    defaultPaymentTermsDays: r.default_payment_terms_days,
    reviewPolicy: r.review_policy,
    printPaperSize: r.print_paper_size,
    printShowLogo: r.print_show_logo,
    printShowBankDetails: r.print_show_bank_details,
    printBankAccountId: r.print_bank_account_id,
    printShowSignature: r.print_show_signature,
    printSignatoryLabel: r.print_signatory_label,
    printTerms: r.print_terms,
    printFooter: r.print_footer,
    printWatermarkPendingReview: r.print_watermark_pending_review,
    upiId: r.upi_id,
    printDesign: r.print_design,
    entryRules: r.entry_rules,
    updatedAt: r.updated_at,
    updatedBy: r.updated_by,
    updatedByName: r.updated_by_name,
  };
}

const SELECT_SETTINGS = `SELECT s.company_id, s.version, s.default_locale, s.tax_inclusive_pricing, s.round_off_enabled,
       s.round_off_ledger_id, s.default_payment_terms_days, s.review_policy, s.print_paper_size, s.print_show_logo,
       s.print_show_bank_details, s.print_bank_account_id, s.print_show_signature, s.print_signatory_label,
       s.print_terms, s.print_footer, s.print_watermark_pending_review, s.upi_id, s.print_design, s.entry_rules, s.updated_at, s.updated_by,
       u.full_name AS updated_by_name
  FROM company_settings s
  LEFT JOIN users u ON u.id = s.updated_by
 WHERE s.company_id = $1`;

/** `forUpdate` locks the row for the rest of the transaction (the write path). */
export async function findSettings(client: PoolClient, companyId: string, forUpdate = false): Promise<SettingsRow | null> {
  // FOR UPDATE cannot lock the nullable side of an outer join, so it targets company_settings only.
  const { rows } = await client.query<SettingsDbRow>(`${SELECT_SETTINGS}${forUpdate ? ' FOR UPDATE OF s' : ''}`, [companyId]);
  return rows[0] ? toSettings(rows[0]) : null;
}

/** Idempotent: a company that already has a row is left alone. */
export async function insertSettingsIfAbsent(client: PoolClient, companyId: string, roundOffLedgerId: string | null): Promise<void> {
  await client.query(
    `INSERT INTO company_settings (company_id, round_off_enabled, round_off_ledger_id)
     VALUES ($1, $2, $3)
     ON CONFLICT (company_id) DO NOTHING`,
    [companyId, roundOffLedgerId !== null, roundOffLedgerId],
  );
}

export async function updateGeneral(client: PoolClient, companyId: string, userId: string, defaultLocale: string): Promise<void> {
  await client.query(
    `UPDATE company_settings SET default_locale = $3, version = version + 1, updated_at = now(), updated_by = $2
      WHERE company_id = $1`,
    [companyId, userId, defaultLocale],
  );
}

export async function updateDocumentDefaults(
  client: PoolClient,
  companyId: string,
  userId: string,
  v: { taxInclusivePricing: boolean; roundOffEnabled: boolean; roundOffLedgerId: string | null; defaultPaymentTermsDays: number },
): Promise<void> {
  await client.query(
    `UPDATE company_settings
        SET tax_inclusive_pricing = $3, round_off_enabled = $4, round_off_ledger_id = $5, default_payment_terms_days = $6,
            version = version + 1, updated_at = now(), updated_by = $2
      WHERE company_id = $1`,
    [companyId, userId, v.taxInclusivePricing, v.roundOffEnabled, v.roundOffLedgerId, v.defaultPaymentTermsDays],
  );
}

export async function updatePrint(
  client: PoolClient,
  companyId: string,
  userId: string,
  v: {
    paperSize: string;
    showLogo: boolean;
    showBankDetails: boolean;
    bankAccountId: string | null;
    showSignature: boolean;
    signatoryLabel: string | null;
    terms: string | null;
    footer: string | null;
    watermarkPendingReview: boolean;
    upiId: string | null;
    design: PrintDesign;
  },
): Promise<void> {
  await client.query(
    `UPDATE company_settings
        SET print_paper_size = $3, print_show_logo = $4, print_show_bank_details = $5, print_bank_account_id = $6,
            print_show_signature = $7, print_signatory_label = $8, print_terms = $9, print_footer = $10,
            print_watermark_pending_review = $11, upi_id = $12, print_design = $13::jsonb, version = version + 1, updated_at = now(), updated_by = $2
      WHERE company_id = $1`,
    [companyId, userId, v.paperSize, v.showLogo, v.showBankDetails, v.bankAccountId, v.showSignature, v.signatoryLabel, v.terms, v.footer, v.watermarkPendingReview, v.upiId, JSON.stringify(v.design)],
  );
}

export async function updateEntryRules(client: PoolClient, companyId: string, userId: string, rules: EntryRulesView): Promise<void> {
  await client.query(
    `UPDATE company_settings SET entry_rules = $3::jsonb, version = version + 1, updated_at = now(), updated_by = $2
      WHERE company_id = $1`,
    [companyId, userId, JSON.stringify(rules)],
  );
}

export async function updateReviewPolicy(client: PoolClient, companyId: string, userId: string, policy: string): Promise<void> {
  await client.query(
    `UPDATE company_settings SET review_policy = $3, version = version + 1, updated_at = now(), updated_by = $2
      WHERE company_id = $1`,
    [companyId, userId, policy],
  );
}

/** A feature change touches only the child table; the section's `version` still moves by one. */
export async function bumpVersion(client: PoolClient, companyId: string, userId: string): Promise<void> {
  await client.query(
    `UPDATE company_settings SET version = version + 1, updated_at = now(), updated_by = $2 WHERE company_id = $1`,
    [companyId, userId],
  );
}

// ------------------------------------------------------------------ overrides

export async function listOverrides(client: PoolClient, companyId: string): Promise<OverrideRow[]> {
  const { rows } = await client.query<{ document_type: string; policy: OverrideRow['policy'] }>(
    `SELECT document_type, policy FROM company_review_policy_overrides WHERE company_id = $1 ORDER BY document_type`,
    [companyId],
  );
  return rows.map((r) => ({ documentType: r.document_type, policy: r.policy }));
}

/** Replaces the whole list: types not in `overrides` are deleted (= inherit). */
export async function replaceOverrides(client: PoolClient, companyId: string, userId: string, overrides: OverrideRow[]): Promise<void> {
  const types = overrides.map((o) => o.documentType);
  await client.query(`DELETE FROM company_review_policy_overrides WHERE company_id = $1 AND NOT (document_type = ANY($2::text[]))`, [companyId, types]);
  for (const o of overrides) {
    await client.query(
      `INSERT INTO company_review_policy_overrides (company_id, document_type, policy, updated_by)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (company_id, document_type)
       DO UPDATE SET policy = EXCLUDED.policy, updated_at = now(), updated_by = EXCLUDED.updated_by`,
      [companyId, o.documentType, o.policy, userId],
    );
  }
}

// ------------------------------------------------------------------- toggles

export async function listToggles(client: PoolClient, companyId: string): Promise<ToggleRow[]> {
  const { rows } = await client.query<{ feature_key: string; enabled: boolean }>(
    `SELECT feature_key, enabled FROM company_feature_toggles WHERE company_id = $1`,
    [companyId],
  );
  return rows.map((r) => ({ featureKey: r.feature_key, enabled: r.enabled }));
}

export async function upsertToggle(client: PoolClient, companyId: string, userId: string, featureKey: string, enabled: boolean): Promise<void> {
  await client.query(
    `INSERT INTO company_feature_toggles (company_id, feature_key, enabled, updated_by)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (company_id, feature_key)
     DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now(), updated_by = EXCLUDED.updated_by`,
    [companyId, featureKey, enabled, userId],
  );
}
