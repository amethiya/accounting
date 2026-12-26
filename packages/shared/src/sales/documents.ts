import { z } from 'zod';

import { isoDateString } from '../inventory/kinds.js';
import { paginated } from '../pagination.js';
import { VALIDATION_CODES } from '../validation-codes.js';
import {
  expectedVersion,
  salesDocumentSummary,
  salesDocumentListQuery,
  salesHeaderFields,
  quotationOutcome,
} from './common.js';

/**
 * Typed bodies per document type (T-1302 and T-1304 endpoint tables). Every body
 * carries inputs only; the server resolves, snapshots and computes every amount.
 */

// ------------------------------------------------------------------ invoices

export const invoiceBody = z
  .object({
    ...salesHeaderFields,
    /** Defaults to the date plus the customer's credit days (or the company's default terms). Not before `date`. */
    dueDate: isoDateString.nullish(),
    /** Defaults to the `sales` ledger default; must be an active income ledger (Q-SAL-07 A). */
    salesLedgerId: z.string().uuid().nullish(),
    /** T-6707: collect TCS on this invoice under this section. The server works out the rate and the amount. */
    tcsSectionCode: z.string().trim().min(1).max(20).nullish(),
  })
  .strict();
export type InvoiceBody = z.infer<typeof invoiceBody>;

/** `post: true` posts at once: needs `sales.approve` and `confirmed: true` (HANDOFF section 9.4). */
export const createInvoiceBody = invoiceBody.extend({ post: z.boolean().default(false), confirmed: z.boolean().optional() });
export type CreateInvoiceBody = z.infer<typeof createInvoiceBody>;

export const updateInvoiceBody = invoiceBody.extend({ expectedVersion });
export type UpdateInvoiceBody = z.infer<typeof updateInvoiceBody>;

export const copyInvoiceBody = z.object({}).strict();
export type CopyInvoiceBody = z.infer<typeof copyInvoiceBody>;

export const salesInvoiceListResponse = paginated(salesDocumentSummary);

/** `GET /sales/tcs-options`: the kinds of sale that carry TCS on a date, the customer's usual one first. */
export const salesTcsOptionsQuery = z.object({ customerId: z.string().uuid(), date: isoDateString });
export type SalesTcsOptionsQuery = z.infer<typeof salesTcsOptionsQuery>;
export const salesTcsOption = z.object({ code: z.string(), name: z.string(), rate: z.string(), noPan: z.boolean(), usual: z.boolean() });
export type SalesTcsOption = z.infer<typeof salesTcsOption>;
export const salesTcsOptions = z.object({ items: z.array(salesTcsOption) });
export type SalesTcsOptions = z.infer<typeof salesTcsOptions>;

// ------------------------------------------------- quotations, orders, challans

export const quotationBody = z
  .object({ ...salesHeaderFields, validUntil: isoDateString.nullish() })
  .strict();
export type QuotationBody = z.infer<typeof quotationBody>;

/** A proforma invoice is a bill sent before the sale: same fields as a quotation, no effect on the books. */
export const proformaBody = quotationBody;
export type ProformaBody = z.infer<typeof proformaBody>;

export const salesOrderBody = z.object({ ...salesHeaderFields }).strict();
export type SalesOrderBody = z.infer<typeof salesOrderBody>;

/** The header `godownId` is honoured on a challan (stock leaves from it). */
export const challanBody = z.object({ ...salesHeaderFields }).strict();
export type ChallanBody = z.infer<typeof challanBody>;

/** `issue: true` issues at once, under the same key and gate as the issue endpoint (T-1304 D2). */
export const createQuotationBody = quotationBody.extend({ issue: z.boolean().default(false) });
export const createProformaBody = proformaBody.extend({ issue: z.boolean().default(false) });
export const createSalesOrderBody = salesOrderBody.extend({ issue: z.boolean().default(false) });
export const createChallanBody = challanBody.extend({ issue: z.boolean().default(false) });
export const updateQuotationBody = quotationBody.extend({ expectedVersion });
export const updateProformaBody = proformaBody.extend({ expectedVersion });
export const updateSalesOrderBody = salesOrderBody.extend({ expectedVersion });
export const updateChallanBody = challanBody.extend({ expectedVersion });
export type CreateQuotationBody = z.infer<typeof createQuotationBody>;
export type CreateSalesOrderBody = z.infer<typeof createSalesOrderBody>;
export type CreateChallanBody = z.infer<typeof createChallanBody>;
export type UpdateQuotationBody = z.infer<typeof updateQuotationBody>;
export type UpdateSalesOrderBody = z.infer<typeof updateSalesOrderBody>;
export type UpdateChallanBody = z.infer<typeof updateChallanBody>;

export const issueDocumentBody = z.object({ expectedVersion }).strict();
export type IssueDocumentBody = z.infer<typeof issueDocumentBody>;

export const quotationOutcomeBody = z.object({ outcome: quotationOutcome, expectedVersion }).strict();
export type QuotationOutcomeBody = z.infer<typeof quotationOutcomeBody>;

export const orderCloseBody = z
  .object({ expectedVersion, reason: z.string().trim().max(500, VALIDATION_CODES.TOO_LONG).optional() })
  .strict();
export type OrderCloseBody = z.infer<typeof orderCloseBody>;

/** Fulfilment and outcome filters (T-1304 #1). */
export const salesOrderLikeListQuery = salesDocumentListQuery.extend({ derivedStatus: z.string().trim().min(1).max(40).optional() });
export type SalesOrderLikeListQuery = z.infer<typeof salesOrderLikeListQuery>;
