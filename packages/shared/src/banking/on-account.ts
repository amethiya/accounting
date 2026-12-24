import { z } from 'zod';

import { isoDateString } from '../inventory/kinds.js';
import { paginated } from '../pagination.js';
import { moneyAmountString } from '../parser-contract.js';
import { allocationEffect, allocationReleaseReason, allocationTargetType } from './common.js';

/**
 * Settle-on-account contract (T-4202; service and routes in T-4203). Money that reached a party ledger outside
 * Banking (statement rows, manual receipt/payment vouchers, journals with one party line) is matched to invoices,
 * bills and expenses. Matching changes open balances only, never the books (Q-FU-01 A). Money is a 2-dp string.
 */

export const onAccountSourceKind = z.enum(['voucher', 'banking_document']);
export type OnAccountSourceKind = z.infer<typeof onAccountSourceKind>;

export const onAccountOrigin = z.enum(['statement', 'manual', 'banking']);
export type OnAccountOrigin = z.infer<typeof onAccountOrigin>;

export const onAccountSide = z.enum(['credit', 'debit']);
export type OnAccountSide = z.infer<typeof onAccountSide>;

export const onAccountVoucherType = z.enum(['receipt', 'payment', 'journal']);
export type OnAccountVoucherType = z.infer<typeof onAccountVoucherType>;

export const onAccountItem = z.object({
  kind: onAccountSourceKind,
  /** The voucher id (kind `voucher`) or the banking document id (kind `banking_document`). */
  id: z.string().uuid(),
  voucherId: z.string().uuid(),
  number: z.string().nullable(),
  date: isoDateString,
  voucherType: onAccountVoucherType,
  origin: onAccountOrigin,
  partyId: z.string().uuid(),
  partyName: z.string(),
  side: onAccountSide,
  amount: z.string(),
  settled: z.string(),
  unsettled: z.string(),
  narration: z.string().nullable(),
  bankingDocType: z.enum(['receipt', 'payment']).nullable(),
});
export type OnAccountItem = z.infer<typeof onAccountItem>;

export const onAccountListQuery = z
  .object({
    partyId: z.string().uuid().optional(),
    side: onAccountSide.optional(),
    origin: onAccountOrigin.optional(),
    from: isoDateString.optional(),
    to: isoDateString.optional(),
    onlyUnsettled: z.enum(['true', 'false']).default('true'),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
  })
  .strict();
export type OnAccountListQuery = z.infer<typeof onAccountListQuery>;

export const onAccountListResponse = paginated(onAccountItem).extend({
  totals: z.object({ unsettledCredit: z.string(), unsettledDebit: z.string() }),
  /**
   * Company-wide practice control for the viewer's side (T-4213 AC5): true when matching a receipt-side or payment-side
   * item is a posted change the viewer may not make. Readable with `banking.view` alone (no `settings.view` needed).
   */
  practiceControl: z.object({ receipt: z.boolean(), payment: z.boolean() }),
});
export type OnAccountListResponse = z.infer<typeof onAccountListResponse>;

export const voucherSettlementLine = z.object({
  targetType: allocationTargetType,
  targetId: z.string().uuid(),
  number: z.string(),
  date: isoDateString,
  amount: z.string(),
  effect: allocationEffect,
  balanceBefore: z.string().optional(),
});
export type VoucherSettlementLine = z.infer<typeof voucherSettlementLine>;

export const releasedVoucherSettlementLine = voucherSettlementLine.extend({
  releasedAt: z.string(),
  releaseReason: allocationReleaseReason,
});
export type ReleasedVoucherSettlementLine = z.infer<typeof releasedVoucherSettlementLine>;

export const voucherSettlementDetail = z.object({
  item: onAccountItem,
  settlements: z.array(voucherSettlementLine),
  /** Released rows, newest first, last 50. */
  released: z.array(releasedVoucherSettlementLine),
  /** Opaque concurrency token; send it back on the PUT (stale token gives BANKING_SETTLEMENT_CHANGED). */
  token: z.string(),
  /** True when this voucher's matching is a posted change the viewer's side may not make (practice-controlled company). */
  postedChangeBlocked: z.boolean(),
});
export type VoucherSettlementDetail = z.infer<typeof voucherSettlementDetail>;

export const putVoucherSettlementsBody = z
  .object({
    token: z.string().min(1),
    allocations: z
      .array(z.object({ targetType: allocationTargetType, targetId: z.string().uuid(), amount: moneyAmountString }).strict())
      .max(200),
  })
  .strict();
export type PutVoucherSettlementsBody = z.infer<typeof putVoucherSettlementsBody>;

export const putVoucherSettlementsResponse = voucherSettlementDetail;
export type PutVoucherSettlementsResponse = VoucherSettlementDetail;
