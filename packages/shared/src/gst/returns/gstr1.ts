import { z } from 'zod';

import { readinessCheckSummary } from './readiness.js';

/** T-1902: the GSTR-1 working contracts. Every money and quantity value is a decimal string. */
export const GSTR1_SECTIONS = ['b2b', 'b2cl', 'b2cs', 'cdnr', 'cdnur', 'exp', 'nil', 'at', 'atadj', 'hsn', 'docs', 'eco'] as const;
export const gstr1Section = z.enum(GSTR1_SECTIONS);
export type Gstr1Section = z.infer<typeof gstr1Section>;

const money = z.string();

export const gstr1SectionTotals = z.object({
  section: gstr1Section,
  documentCount: z.number().int(),
  invoiceValue: money,
  taxable: money,
  igst: money,
  cgst: money,
  sgst: money,
  cess: money,
});
export type Gstr1SectionTotals = z.infer<typeof gstr1SectionTotals>;

/** The period is checked in the service (`GST_PERIOD_INVALID` 422), so a malformed one gets the GST reason, not a generic one. */
const periodParam = z.string().trim().min(1).max(10);

export const gstr1SummaryQuery = z.object({ period: periodParam });
export type Gstr1SummaryQuery = z.infer<typeof gstr1SummaryQuery>;

export const gstr1SummaryView = z.object({
  period: z.string(),
  range: z.object({ from: z.string(), to: z.string() }),
  company: z.object({ gstin: z.string(), legalName: z.string(), stateCode: z.string() }),
  sections: z.array(gstr1SectionTotals),
  /** Net outward tax: B2B + B2CL + B2CS + EXP + advances received, minus the credit notes and the advances now invoiced (B2CS is already net). */
  totals: z.object({ taxable: money, igst: money, cgst: money, sgst: money, cess: money }),
  checks: z.array(readinessCheckSummary),
  rulesUsed: z.object({
    b2clThreshold: money,
    creditNoteDeadline: z.string(),
    hsnMinDigits: z.number().int(),
    hsnSplit: z.boolean(),
  }),
  generatedAt: z.string(),
});
export type Gstr1SummaryView = z.infer<typeof gstr1SummaryView>;

export const gstr1Item = z.object({ rate: z.string(), taxable: money, igst: money, cgst: money, sgst: money, cess: money });
export type Gstr1Item = z.infer<typeof gstr1Item>;

export const gstr1DocRow = z.object({
  documentId: z.string().uuid(),
  documentType: z.enum(['sales_invoice', 'credit_note']),
  number: z.string(),
  date: z.string(),
  counterpartyName: z.string(),
  counterpartyGstin: z.string().nullable(),
  placeOfSupply: z.string(),
  invoiceValue: money,
  items: z.array(gstr1Item),
  taxable: money,
  igst: money,
  cgst: money,
  sgst: money,
  cess: money,
  original: z.object({ number: z.string(), date: z.string() }).optional(),
  /** The document came in through an online shop's sales file: it has no page of its own in the app. */
  viaShop: z.boolean().optional(),
  subType: z.enum(['B2CL', 'EXPWP', 'EXPWOP', 'WPAY', 'WOPAY', 'R']).optional(),
});
export type Gstr1DocRow = z.infer<typeof gstr1DocRow>;

export const gstr1B2csRow = z.object({
  placeOfSupply: z.string(),
  supplyType: z.enum(['INTRA', 'INTER']),
  rate: z.string(),
  taxable: money,
  igst: money,
  cgst: money,
  sgst: money,
  cess: money,
});
export type Gstr1B2csRow = z.infer<typeof gstr1B2csRow>;

export const GSTR1_NIL_SUPPLY_TYPES = ['INTRB2B', 'INTRAB2B', 'INTRB2C', 'INTRAB2C'] as const;
export const gstr1NilRow = z.object({
  supplyType: z.enum(GSTR1_NIL_SUPPLY_TYPES),
  nilRated: money,
  exempt: money,
  nonGst: money,
});
export type Gstr1NilRow = z.infer<typeof gstr1NilRow>;

export const gstr1HsnRow = z.object({
  split: z.enum(['b2b', 'b2c']).nullable(),
  hsn: z.string(),
  description: z.string(),
  uqc: z.string(),
  quantity: money,
  rate: z.string(),
  totalValue: money,
  taxable: money,
  igst: money,
  cgst: money,
  sgst: money,
  cess: money,
});
export type Gstr1HsnRow = z.infer<typeof gstr1HsnRow>;

export const gstr1DocsRow = z.object({
  docType: z.enum(['invoice', 'credit_note']),
  seriesKey: z.string(),
  from: z.string(),
  to: z.string(),
  total: z.number().int(),
  cancelled: z.number().int(),
  netIssued: z.number().int(),
});
export type Gstr1DocsRow = z.infer<typeof gstr1DocsRow>;

/**
 * T-6704, Table 11: money received before the invoice (`at`, 11A) and earlier advances now covered by an invoice (`atadj`,
 * 11B), one row per place of supply and rate. `taxable` is the advance without its tax.
 */
export const gstr1AdvanceRow = gstr1B2csRow;
export type Gstr1AdvanceRow = Gstr1B2csRow;

/**
 * Table 14(a): what was sold through each online shop that collects tax at source, net of returns. The same sales are also
 * in Tables 4 to 10, so this section is never added to the return's totals.
 */
export const gstr1EcoRow = z.object({
  shopId: z.string().uuid(),
  shopName: z.string(),
  /** Null = not entered yet; the row then stays out of the files. */
  shopGstin: z.string().nullable(),
  taxable: money,
  igst: money,
  cgst: money,
  sgst: money,
  cess: money,
});
export type Gstr1EcoRow = z.infer<typeof gstr1EcoRow>;

export const GSTR1_PAGE_SIZE_MAX = 200;
export const gstr1SectionQuery = z.object({
  period: periodParam,
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(GSTR1_PAGE_SIZE_MAX).default(50),
  search: z.string().trim().min(2).max(60).optional(),
});
export type Gstr1SectionQuery = z.infer<typeof gstr1SectionQuery>;

export const gstr1SectionParams = z.object({ section: z.string() });

const sectionResponse = <S extends Gstr1Section, R extends z.ZodTypeAny>(section: S, row: R) =>
  z.object({ section: z.literal(section), rows: z.array(row), total: z.number().int(), totals: gstr1SectionTotals });

export const gstr1SectionResponse = z.discriminatedUnion('section', [
  sectionResponse('b2b', gstr1DocRow),
  sectionResponse('b2cl', gstr1DocRow),
  sectionResponse('b2cs', gstr1B2csRow),
  sectionResponse('cdnr', gstr1DocRow),
  sectionResponse('cdnur', gstr1DocRow),
  sectionResponse('exp', gstr1DocRow),
  sectionResponse('nil', gstr1NilRow),
  sectionResponse('at', gstr1AdvanceRow),
  sectionResponse('atadj', gstr1AdvanceRow),
  sectionResponse('hsn', gstr1HsnRow),
  sectionResponse('docs', gstr1DocsRow),
  sectionResponse('eco', gstr1EcoRow),
]);
export type Gstr1SectionResponse = z.infer<typeof gstr1SectionResponse>;
