import { z } from 'zod';

import { isoDateString } from '../inventory/kinds.js';
import { moneyAmountString } from '../parser-contract.js';
import {
  allocationEffect,
  allocationReleaseReason,
  allocationTargetType,
  bankingDocType,
  bankingInstrument,
  settlementStatus,
} from './common.js';

/**
 * Bill-wise allocation contract (T-1601; behaviour in T-1602). A receipt settles sales invoices; a payment
 * settles purchase bills and payable expenses; a `refund` reduces a credit balance (Q-BNK-12 A). The server
 * derives `effect`, snapshots and balances; a body names only the target and the amount.
 */

export const allocationInput = z
  .object({
    targetType: allocationTargetType,
    targetId: z.string().uuid(),
    amount: moneyAmountString,
  })
  .strict();
export type AllocationInput = z.infer<typeof allocationInput>;

/** One row of `openItem` lists (T-1602 #1). */
export const openItem = z.object({
  targetType: allocationTargetType,
  targetId: z.string().uuid(),
  number: z.string(),
  date: z.string(),
  dueDate: z.string().nullable(),
  /** Whole days past the due date, from today; 0 when not due. */
  overdueDays: z.number().int().min(0),
  partyAmount: z.string(),
  adjustments: z.string(),
  settled: z.string(),
  refunded: z.string(),
  balance: z.string(),
  /** Live allocations of drafts and submissions, shown as pending (Q-BNK-14 A). */
  pendingAllocated: z.string(),
  status: settlementStatus,
  effect: allocationEffect,
});
export type OpenItem = z.infer<typeof openItem>;

export const openItemsQuery = z
  .object({
    partyId: z.string().uuid(),
    direction: z.enum(['receipt', 'payment']).optional(),
    excludeDocumentId: z.string().uuid().optional(),
  })
  .strict();
export type OpenItemsQuery = z.infer<typeof openItemsQuery>;

export const openItemsResponse = z.object({
  party: z.object({ id: z.string().uuid(), name: z.string(), type: z.string(), gstin: z.string().nullable() }),
  items: z.array(openItem),
  totals: z.object({ receivable: z.string(), payable: z.string() }),
  partyLedgerBalance: z.string(),
  /** Party-ledger movement that came from outside Banking (statement or manual vouchers; Q-BNK-03 A). */
  unallocatedFromOtherSources: z.string(),
});
export type OpenItemsResponse = z.infer<typeof openItemsResponse>;

/** The payments panel of one target (T-1602 #2). */
export const settlementAllocation = z.object({
  documentId: z.string().uuid(),
  docType: bankingDocType,
  number: z.string().nullable(),
  date: z.string(),
  amount: z.string(),
  effect: allocationEffect,
  state: z.enum(['posted', 'pending', 'bounced']),
  instrument: bankingInstrument,
  chequeNumber: z.string().nullable(),
  /** T-4202: `voucher` rows are matches of an on-account voucher (documentId = the voucher id); old payloads parse as `banking`. */
  source: z.enum(['banking', 'voucher']).default('banking'),
  voucherId: z.string().uuid().nullable().default(null),
  voucherType: z.enum(['receipt', 'payment', 'journal']).nullable().default(null),
});

export const settlementView = z.object({
  targetType: allocationTargetType,
  targetId: z.string().uuid(),
  number: z.string(),
  partyAmount: z.string(),
  adjustments: z.string(),
  balance: z.string(),
  status: settlementStatus,
  allocations: z.array(settlementAllocation),
});
export type SettlementView = z.infer<typeof settlementView>;

export const settlementsQuery = z.object({
  ids: z
    .string()
    .transform((v) => v.split(',').map((s) => s.trim()).filter((s) => s.length > 0))
    .pipe(z.array(z.string().uuid()).min(1).max(100)),
});
export type SettlementsQuery = z.infer<typeof settlementsQuery>;

export const settlementsResponse = z.object({ items: z.array(settlementView) });

/** A released allocation row, shown on a posted document's detail (newest first, last 50). */
export const releasedAllocationView = z.object({
  id: z.string().uuid(),
  lineNo: z.number().int(),
  targetType: allocationTargetType,
  targetId: z.string().uuid(),
  number: z.string(),
  date: z.string(),
  effect: allocationEffect,
  amount: z.string(),
  releasedAt: z.string(),
  releaseReason: allocationReleaseReason,
});

export const allocationView = z.object({
  id: z.string().uuid(),
  lineNo: z.number().int(),
  targetType: allocationTargetType,
  targetId: z.string().uuid(),
  number: z.string(),
  date: isoDateString,
  effect: allocationEffect,
  amount: z.string(),
  currentBalance: z.string(),
  status: settlementStatus,
});
export type AllocationView = z.infer<typeof allocationView>;

/**
 * T-1602 D1: the base figures an owning module (sales, purchase, expenses) returns for settlement. Banking
 * never reads those tables; it combines these with its own allocation sums (`computeTargetBalance`).
 * `ids` returns any status (a draft or voided document shows why it cannot be settled); without `ids` only
 * posted documents come back, at most 1,000, ordered by due date (nulls last), date, number.
 */
export interface SettlementBase {
  id: string;
  number: string | null;
  date: string;
  dueDate: string | null;
  partyId: string;
  partyName: string;
  status: string;
  /** The document's grand total: what its voucher posted to the party's ledger. */
  partyAmount: string;
  /** Sum of posted credit notes (sales) or debit notes (purchase) linked to the document; 0.00 for expenses. */
  adjustments: string;
}

export interface SettlementBaseFilter {
  partyId?: string | undefined;
  ids?: string[] | undefined;
  status?: 'posted' | undefined;
  /** For reading every document in steps of `SETTLEMENT_BASE_LIMIT`. */
  offset?: number | undefined;
}

export const SETTLEMENT_BASE_LIMIT = 1000;
