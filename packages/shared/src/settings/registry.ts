import { z } from 'zod';

/**
 * T-0901 D7 — two registries, data not behaviour. The web shows only
 * `available` entries, so nothing that does not exist yet is switchable. Each
 * later module flips `available` in its own ticket.
 */

export const reviewPolicy = z.enum(['auto', 'practice', 'internal', 'none']);
export type ReviewPolicy = z.infer<typeof reviewPolicy>;

/** A policy that is actually applied: `auto` is always resolved to one of these. */
export const effectiveReviewPolicy = z.enum(['practice', 'internal', 'none']);
export type EffectiveReviewPolicy = z.infer<typeof effectiveReviewPolicy>;

export interface ReviewDocumentTypeDef {
  key: string;
  /** The permission module the document belongs to. */
  module: string;
  /** Whether the document posts to the books (Q-REV-02 A: a non-posting type is not reviewed by default). */
  posts: boolean;
  /** Whether it appears in the review-policy screen. `statement_batch` is a gate type only (Q-REV-14 A). */
  reviewable: boolean;
  available: boolean;
}

export const REVIEW_DOCUMENT_TYPES = [
  { key: 'manual_voucher', module: 'accounting', posts: true, reviewable: true, available: true },
  { key: 'statement_batch', module: 'statement', posts: true, reviewable: false, available: true },
  { key: 'sales_invoice', module: 'sales', posts: true, reviewable: true, available: true },
  { key: 'credit_note', module: 'sales', posts: true, reviewable: true, available: true },
  { key: 'quotation', module: 'sales', posts: false, reviewable: true, available: true },
  { key: 'proforma_invoice', module: 'sales', posts: false, reviewable: true, available: true },
  { key: 'sales_order', module: 'sales', posts: false, reviewable: true, available: true },
  { key: 'delivery_challan', module: 'sales', posts: false, reviewable: true, available: true },
  { key: 'purchase_order', module: 'purchase', posts: false, reviewable: true, available: true },
  { key: 'purchase_bill', module: 'purchase', posts: true, reviewable: true, available: true },
  { key: 'debit_note', module: 'purchase', posts: true, reviewable: true, available: true },
  { key: 'expense', module: 'expenses', posts: true, reviewable: true, available: true },
  { key: 'stock_transfer', module: 'inventory', posts: false, reviewable: true, available: true },
  { key: 'stock_adjustment', module: 'inventory', posts: false, reviewable: true, available: true },
  { key: 'receipt', module: 'banking', posts: true, reviewable: true, available: true },
  { key: 'payment', module: 'banking', posts: true, reviewable: true, available: true },
  { key: 'contra', module: 'banking', posts: true, reviewable: true, available: true },
] as const satisfies readonly ReviewDocumentTypeDef[];

export type ReviewDocumentType = (typeof REVIEW_DOCUMENT_TYPES)[number]['key'];

export function findReviewDocumentType(key: string): ReviewDocumentTypeDef | undefined {
  return REVIEW_DOCUMENT_TYPES.find((t) => t.key === key);
}

export interface CompanyFeatureDef {
  key: string;
  module: string;
  default: boolean;
  available: boolean;
}

/** Q-SET-03 A defaults. All `available: false` until their module ships. */
export const COMPANY_FEATURES = [
  { key: 'quotations', module: 'sales', default: true, available: true },
  { key: 'proforma_invoices', module: 'sales', default: false, available: true },
  { key: 'sales_orders', module: 'sales', default: false, available: true },
  { key: 'delivery_challans', module: 'sales', default: false, available: true },
  { key: 'recurring_invoices', module: 'sales', default: false, available: true },
  { key: 'sales_agents', module: 'sales', default: false, available: true },
  { key: 'purchase_orders', module: 'purchase', default: false, available: true },
  { key: 'recurring_expenses', module: 'expenses', default: false, available: true },
  { key: 'inventory', module: 'inventory', default: true, available: true },
  { key: 'multi_godown', module: 'inventory', default: false, available: true },
  { key: 'stock_batches', module: 'inventory', default: false, available: true },
  { key: 'second_units', module: 'inventory', default: false, available: true },
  { key: 'free_quantity', module: 'inventory', default: false, available: true },
  { key: 'barcodes', module: 'inventory', default: false, available: true },
  { key: 'packing_material', module: 'inventory', default: false, available: true },
  { key: 'cost_centres', module: 'masters', default: false, available: false },
  // Specialist features: off until the company switches them on; the menu shows them only then.
  { key: 'fixed_assets', module: 'fixedassets', default: false, available: true },
  { key: 'loans', module: 'loans', default: false, available: true },
  { key: 'crm', module: 'crm', default: false, available: true },
  { key: 'payroll', module: 'payroll', default: false, available: true },
  { key: 'projects', module: 'projects', default: false, available: true },
  { key: 'procurement', module: 'procurement', default: false, available: true },
  { key: 'manufacturing', module: 'manufacturing', default: false, available: true },
  { key: 'job_work', module: 'manufacturing', default: false, available: true },
  { key: 'pos', module: 'pos', default: false, available: true },
  { key: 'multi_currency', module: 'multicurrency', default: false, available: true },
  { key: 'share_accounts', module: 'accounting', default: false, available: true },
  { key: 'market_yard', module: 'sales', default: false, available: true },
  { key: 'trading_accounts', module: 'accounting', default: false, available: true },
  { key: 'ticker', module: 'dashboard', default: false, available: true },
] as const satisfies readonly CompanyFeatureDef[];

export type CompanyFeatureKey = (typeof COMPANY_FEATURES)[number]['key'];

export function findCompanyFeature(key: string): CompanyFeatureDef | undefined {
  return COMPANY_FEATURES.find((f) => f.key === key);
}
