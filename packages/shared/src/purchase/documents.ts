import { z } from 'zod';

import { isoDateString, unitCostString } from '../inventory/kinds.js';
import { paginated } from '../pagination.js';
import { expectedVersion } from '../sales/common.js';
import { VALIDATION_CODES } from '../validation-codes.js';
import {
  PURCHASE_SUPPLIER_BILL_NUMBER_MAX,
  purchaseDocumentSummary,
  purchaseDocumentListQuery,
  purchaseHeaderFields,
} from './common.js';

/**
 * Typed bodies per document type (T-1402 and T-1404 endpoint tables). Every body carries inputs
 * only; the server resolves, snapshots and computes every amount.
 */

// --------------------------------------------------------------------- bills

export const billBody = z
  .object({
    ...purchaseHeaderFields,
    /** The supplier's own bill number; required at submit and post (D2), 1 to 40 characters. */
    supplierBillNumber: z.string().trim().min(1, VALIDATION_CODES.REQUIRED).max(PURCHASE_SUPPLIER_BILL_NUMBER_MAX, VALIDATION_CODES.TOO_LONG).nullish(),
    /** Defaults to `date`; not after `date` (D2). */
    supplierBillDate: isoDateString.nullish(),
    /** The total printed on the supplier's bill, for the mismatch warning (never drives posting). */
    supplierBillTotal: unitCostString.nullish(),
    /** Defaults to the date plus the supplier's credit days (or the company's default terms). Not before `date`. */
    dueDate: isoDateString.nullish(),
    /** Defaults to the `purchase` ledger default; an active expense or fixed asset ledger (D11). */
    purchaseLedgerId: z.string().uuid().nullish(),
  })
  .strict();
export type BillBody = z.infer<typeof billBody>;

/** `post: true` posts at once: needs `purchase.approve` and `confirmed: true` (HANDOFF section 9.4). */
export const createBillBody = billBody.extend({ post: z.boolean().default(false), confirmed: z.boolean().optional() });
export type CreateBillBody = z.infer<typeof createBillBody>;

export const updateBillBody = billBody.extend({ expectedVersion });
export type UpdateBillBody = z.infer<typeof updateBillBody>;

export const purchaseBillListResponse = paginated(purchaseDocumentSummary);

// ------------------------------------------------------------ purchase orders

export const purchaseOrderBody = z
  .object({
    ...purchaseHeaderFields,
    expectedDate: isoDateString.nullish(),
    terms: z.string().trim().max(2000, VALIDATION_CODES.TOO_LONG).nullish(),
  })
  .strict();
export type PurchaseOrderBody = z.infer<typeof purchaseOrderBody>;

/** `issue: true` issues at once, under the same key and gate as the issue endpoint (T-1404). */
export const createPurchaseOrderBody = purchaseOrderBody.extend({ issue: z.boolean().default(false) });
export type CreatePurchaseOrderBody = z.infer<typeof createPurchaseOrderBody>;

export const updatePurchaseOrderBody = purchaseOrderBody.extend({ expectedVersion });
export type UpdatePurchaseOrderBody = z.infer<typeof updatePurchaseOrderBody>;

export const purchaseIssueBody = z.object({ expectedVersion }).strict();
export type PurchaseIssueBody = z.infer<typeof purchaseIssueBody>;

export const purchaseOrderCloseBody = z
  .object({ expectedVersion, reason: z.string().trim().max(500, VALIDATION_CODES.TOO_LONG).optional() })
  .strict();
export type PurchaseOrderCloseBody = z.infer<typeof purchaseOrderCloseBody>;

/** Fulfilment filter for orders (T-1404 #1). */
export const purchaseOrderListQuery = purchaseDocumentListQuery.extend({ derivedStatus: z.string().trim().min(1).max(40).optional() });
export type PurchaseOrderListQuery = z.infer<typeof purchaseOrderListQuery>;

export const purchaseOrderListResponse = paginated(purchaseDocumentSummary);
