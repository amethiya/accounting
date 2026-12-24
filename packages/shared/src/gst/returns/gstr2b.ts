import { z } from 'zod';

import { paginated } from '../../pagination.js';

/**
 * T-1905: GSTR-2B uploads. The portal file (JSON or Excel) is stored, imported by a worker into one row per supplier
 * document, and the single active upload per month is what ITC matching (T-1906) reads.
 */

export const GST_2B_SECTIONS = ['b2b', 'b2ba', 'cdnr', 'cdnra'] as const;
export type Gst2bSection = (typeof GST_2B_SECTIONS)[number];

export const GST_2B_UPLOAD_STATUSES = ['queued', 'processing', 'ready', 'failed'] as const;
export type Gst2bUploadStatus = (typeof GST_2B_UPLOAD_STATUSES)[number];

/** Worker error codes stored on a failed upload (shown through the `errors:` keys in the web). */
export const GST_2B_IMPORT_ERROR_CODES = [
  'GST_2B_GSTIN_MISMATCH',
  'GST_2B_PERIOD_MISSING',
  'GST_2B_PERIOD_INVALID',
  'GST_2B_JSON_INVALID',
  'GST_2B_PARSER_FAILED',
] as const;
export type Gst2bImportErrorCode = (typeof GST_2B_IMPORT_ERROR_CODES)[number];

export const GST_2B_JSON_MAX_BYTES = 25 * 1024 * 1024;
export const GST_2B_XLSX_MAX_BYTES = 10 * 1024 * 1024;

/** Shape check only (15 characters); the checksum is not verified because the portal is the authority here. */
export const GSTIN_SHAPE_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/**
 * D5: upper-case, spaces and the characters `/ - _ .` removed, leading zeros stripped ("INV/0012" and "inv-12" agree).
 * A number made only of zeros normalises to "0".
 */
export function normaliseDocNumber(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[\s/\-_.]/g, '');
  const stripped = cleaned.replace(/^0+/, '');
  return stripped === '' ? (cleaned === '' ? '' : '0') : stripped;
}

/** Start year of the financial year (April to March) a `YYYY-MM-DD` date falls in. */
export function financialYearStart(isoDate: string): number {
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  return month >= 4 ? year : year - 1;
}

/** D5: `supplier_gstin | doc_type | normalised doc number | FY start year of the document date`. */
export function gst2bRowKey(input: { supplierGstin: string; docType: string; docNumber: string; docDate: string }): string {
  return [input.supplierGstin.toUpperCase(), input.docType, normaliseDocNumber(input.docNumber), String(financialYearStart(input.docDate))].join('|');
}

const money = z.string();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const gst2bSummary = z.object({
  bySection: z.array(
    z.object({ section: z.enum(GST_2B_SECTIONS), count: z.number().int(), taxable: money, igst: money, cgst: money, sgst: money, cess: money }),
  ),
  skipped: z.array(z.object({ section: z.string(), count: z.number().int() })),
  warnings: z.array(z.object({ code: z.string(), detail: z.string() })),
});
export type Gst2bSummary = z.infer<typeof gst2bSummary>;

export const gst2bUploadView = z.object({
  id: z.string().uuid(),
  period: z.string().nullable(),
  sourceFormat: z.enum(['json', 'xlsx']),
  fileName: z.string(),
  sizeBytes: z.number().int(),
  status: z.enum(GST_2B_UPLOAD_STATUSES),
  errorCode: z.string().nullable(),
  isActive: z.boolean(),
  supersededBy: z.string().uuid().nullable(),
  rowCount: z.number().int(),
  supplierCount: z.number().int(),
  summary: gst2bSummary.nullable(),
  uploadedBy: z.object({ id: z.string().uuid(), name: z.string() }),
  uploadedAt: z.string(),
  processedAt: z.string().nullable(),
  discardedAt: z.string().nullable(),
});
export type Gst2bUploadView = z.infer<typeof gst2bUploadView>;

export const gst2bUploadIdParams = z.object({ id: z.string().uuid() });

const monthPeriod = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'must be YYYY-MM');
const boolQuery = z.enum(['true', 'false']).transform((v) => v === 'true');

export const gst2bUploadListQuery = z.object({
  period: monthPeriod.optional(),
  status: z.enum(GST_2B_UPLOAD_STATUSES).optional(),
  includeDiscarded: boolQuery.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(25),
});
export type Gst2bUploadListQuery = z.infer<typeof gst2bUploadListQuery>;
export const gst2bUploadListResponse = paginated(gst2bUploadView);
export type Gst2bUploadListResponse = z.infer<typeof gst2bUploadListResponse>;

export const gst2bRowView = z.object({
  id: z.string().uuid(),
  rowKey: z.string(),
  section: z.enum(GST_2B_SECTIONS),
  docType: z.enum(['invoice', 'credit_note', 'debit_note']),
  supplierGstin: z.string(),
  supplierName: z.string().nullable(),
  docNumber: z.string(),
  docDate: isoDate,
  originalDocNumber: z.string().nullable(),
  placeOfSupply: z.string().nullable(),
  reverseCharge: z.boolean(),
  itcAvailable: z.boolean(),
  itcUnavailableReason: z.string().nullable(),
  invoiceValue: money,
  taxable: money,
  igst: money,
  cgst: money,
  sgst: money,
  cess: money,
  supplierPeriod: z.string().nullable(),
  supplierFilingDate: isoDate.nullable(),
});
export type Gst2bRowView = z.infer<typeof gst2bRowView>;

export const gst2bRowListQuery = z.object({
  section: z.enum(GST_2B_SECTIONS).optional(),
  supplierGstin: z.string().trim().toUpperCase().regex(GSTIN_SHAPE_RE).optional(),
  search: z.string().trim().min(2).max(60).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});
export type Gst2bRowListQuery = z.infer<typeof gst2bRowListQuery>;
export const gst2bRowListResponse = paginated(gst2bRowView);
export type Gst2bRowListResponse = z.infer<typeof gst2bRowListResponse>;
