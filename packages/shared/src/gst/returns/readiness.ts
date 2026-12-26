import { z } from 'zod';

/** T-1902 D8: what could make the offline tool reject a GSTR-1 file, found before the accountant exports. */
export const READINESS_CODES = [
  'company_not_registered',
  'hsn_missing',
  'invoice_number_too_long',
  'customer_gstin_invalid',
  'hsn_too_short',
  'unit_unmapped',
  'unclassified_zero_rate',
  'late_credit_note',
  'pending_documents',
  'pos_other_territory',
  'advances_not_reported',
  'advance_not_used',
  'shop_gstin_missing',
  'shop_number_missing',
] as const;
export const readinessCode = z.enum(READINESS_CODES);
export type ReadinessCode = z.infer<typeof readinessCode>;

export const readinessSeverity = z.enum(['error', 'warning', 'info']);
export type ReadinessSeverity = z.infer<typeof readinessSeverity>;

/** The fixed severity of each check. */
export const READINESS_SEVERITY: Readonly<Record<ReadinessCode, ReadinessSeverity>> = {
  company_not_registered: 'error',
  hsn_missing: 'error',
  invoice_number_too_long: 'error',
  customer_gstin_invalid: 'error',
  hsn_too_short: 'warning',
  unit_unmapped: 'warning',
  unclassified_zero_rate: 'warning',
  late_credit_note: 'warning',
  pending_documents: 'info',
  pos_other_territory: 'info',
  advances_not_reported: 'info',
  advance_not_used: 'warning',
  shop_gstin_missing: 'error',
  shop_number_missing: 'warning',
};

export const READINESS_SAMPLE_MAX = 20;

export const readinessSample = z.object({
  kind: z.enum(['sales_invoice', 'credit_note', 'tax_rate', 'unit', 'item', 'shop', 'voucher', 'advance']),
  id: z.string().nullable(),
  label: z.string(),
  date: z.string().nullable(),
  detail: z.string().nullable(),
});
export type ReadinessSample = z.infer<typeof readinessSample>;

export const readinessCheck = z.object({
  code: readinessCode,
  severity: readinessSeverity,
  count: z.number().int(),
  sample: z.array(readinessSample).max(READINESS_SAMPLE_MAX),
});
export type ReadinessCheck = z.infer<typeof readinessCheck>;

export const readinessCheckSummary = z.object({ code: readinessCode, severity: readinessSeverity, count: z.number().int() });
export type ReadinessCheckSummary = z.infer<typeof readinessCheckSummary>;

export const gstReadinessQuery = z.object({ period: z.string().trim().min(1).max(10) });
export type GstReadinessQuery = z.infer<typeof gstReadinessQuery>;

export const gstReadinessView = z.object({
  period: z.string(),
  registered: z.boolean(),
  company: z.object({ gstin: z.string().nullable(), stateCode: z.string().nullable(), legalName: z.string() }),
  checks: z.array(readinessCheck),
});
export type GstReadinessView = z.infer<typeof gstReadinessView>;
