import { z } from 'zod';

import { reportMeta } from './common.js';
import { outstandingBillRow, outstandingSide } from './outstanding.js';
import { balanceView } from '../accounting/books.js';
import { voucherType } from '../accounting/vouchers.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * T-1711 - party statement (a customer's or supplier's control-ledger statement, with the documents still open
 * at the end date) and the balance confirmation letter (Q-RPT-04 A). Money is a decimal string.
 */

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, VALIDATION_CODES.DATE_INVALID);
const money = z.string();
const boolStringDefaultTrue = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .default(true)
  .transform((v) => v === true || v === 'true');

export const PARTY_STATEMENT_MAX_PAGE_SIZE = 500;

export const partyStatementQuery = z.object({
  partyId: z.string().uuid(),
  dateFrom: isoDate,
  dateTo: isoDate,
  includeOpenItems: boolStringDefaultTrue,
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(PARTY_STATEMENT_MAX_PAGE_SIZE).default(100),
});
export type PartyStatementQuery = z.infer<typeof partyStatementQuery>;

/** Q-RPT-04 A: the letter states the balance as on `dateTo` and carries the ledger extract for the range. */
export const balanceConfirmationQuery = z.object({
  partyId: z.string().uuid(),
  dateFrom: isoDate,
  dateTo: isoDate,
});
export type BalanceConfirmationQuery = z.infer<typeof balanceConfirmationQuery>;

const page = z.object({
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
  totalPages: z.number().int(),
});

const partyBlock = z.object({
  id: z.string().uuid(),
  name: z.string(),
  gstin: z.string().nullable(),
  partyType: z.enum(['customer', 'supplier', 'both']),
  billingAddress: z.string().nullable(),
  ledgerId: z.string().uuid(),
});

/** D2: `document` is null for v1 (no owning module offers a by-voucher lookup); the row's `number` is the voucher number. */
export const partyStatementRow = z.object({
  voucherId: z.string().uuid(),
  date: z.string(),
  type: voucherType,
  number: z.string().nullable(),
  document: z.object({ type: z.string(), id: z.string().uuid(), number: z.string().nullable(), dueDate: z.string().nullable() }).nullable(),
  particulars: z.string(),
  narration: z.string().nullable(),
  debit: money,
  credit: money,
  balance: balanceView,
});
export type PartyStatementRow = z.infer<typeof partyStatementRow>;

const bucketAmounts = z.object({ d0_30: money, d31_60: money, d61_90: money, d90_plus: money });

export const partyStatementOpenItems = z.object({
  side: outstandingSide,
  items: z.array(outstandingBillRow),
  /** T-1710 D5: shown on the receivables side only for a `both` party. */
  onAccount: money,
  notDue: money,
  buckets: bucketAmounts,
  openTotal: money,
  netOutstanding: money,
});
export type PartyStatementOpenItems = z.infer<typeof partyStatementOpenItems>;

export const partyStatementResponse = page.extend({
  meta: reportMeta,
  party: partyBlock,
  opening: balanceView,
  data: z.array(partyStatementRow),
  totals: z.object({ debit: money, credit: money }),
  closing: balanceView,
  pageOpening: balanceView,
  openItems: z.array(partyStatementOpenItems).nullable(),
});
export type PartyStatementResponse = z.infer<typeof partyStatementResponse>;

export const balanceConfirmationResponse = z.object({
  meta: reportMeta,
  party: partyBlock,
  /** The balance the letter states: the ledger closing at `dateTo`. */
  balance: balanceView,
  statement: partyStatementResponse,
});
export type BalanceConfirmationResponse = z.infer<typeof balanceConfirmationResponse>;
