import { z } from 'zod';

import { reportMeta } from './common.js';
import { balanceView } from '../accounting/books.js';
import { voucherType } from '../accounting/vouchers.js';
import { paginated } from '../pagination.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * T-1703 - cash book, bank book and journal (voucher) register. Money is a decimal string; a balance is an
 * unsigned amount plus its side. Cash and bank books say Receipts / Payments (a debit / credit on the money
 * ledger). Ranges may span financial years: cash and bank are balance-sheet ledgers and carry forward.
 */
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, VALIDATION_CODES.DATE_INVALID);
const boolString = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

/** The most days a voucher register may cover. */
export const VOUCHER_REGISTER_MAX_DAYS = 366;

export const cashBookQuery = z.object({
  dateFrom: isoDate,
  dateTo: isoDate,
  ledgerId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});
export type CashBookQuery = z.infer<typeof cashBookQuery>;

export const bankBookQuery = cashBookQuery.extend({ ledgerId: z.string().uuid() });
export type BankBookQuery = z.infer<typeof bankBookQuery>;

export const cashBankBookRow = z.object({
  voucherId: z.string().uuid(),
  date: z.string(),
  type: voucherType,
  number: z.string().nullable(),
  counterLedgers: z.array(z.object({ id: z.string().uuid(), name: z.string() })),
  counterLedgerCount: z.number().int(),
  narration: z.string().nullable(),
  receipt: z.string(),
  payment: z.string(),
  balance: balanceView,
  instrumentReference: z.string().nullable(),
});
export type CashBankBookRow = z.infer<typeof cashBankBookRow>;

export const cashBankBookResponse = paginated(cashBankBookRow).extend({
  /** The ledgers the book covers (one for a bank book or a single cash ledger, several when cash is combined). */
  ledgers: z.array(z.object({ id: z.string().uuid(), name: z.string(), groupName: z.string() })),
  opening: balanceView,
  closing: balanceView,
  totals: z.object({ receipt: z.string(), payment: z.string() }),
  pageOpening: balanceView,
  meta: reportMeta,
});
export type CashBankBookResponse = z.infer<typeof cashBankBookResponse>;

export const voucherRegisterQuery = z.object({
  dateFrom: isoDate,
  dateTo: isoDate,
  type: voucherType.default('journal'),
  includeVoided: boolString,
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});
export type VoucherRegisterQuery = z.infer<typeof voucherRegisterQuery>;

export const voucherRegisterRow = z.object({
  voucherId: z.string().uuid(),
  date: z.string(),
  type: voucherType,
  number: z.string().nullable(),
  narration: z.string().nullable(),
  status: z.enum(['posted', 'voided']),
  sourceModule: z.string(),
  lines: z.array(z.object({ ledgerId: z.string().uuid(), ledgerName: z.string(), debit: z.string(), credit: z.string() })),
  total: z.string(),
});
export type VoucherRegisterRow = z.infer<typeof voucherRegisterRow>;

export const voucherRegisterResponse = paginated(voucherRegisterRow).extend({
  totals: z.object({ debit: z.string(), credit: z.string(), count: z.number().int() }),
  meta: reportMeta,
});
export type VoucherRegisterResponse = z.infer<typeof voucherRegisterResponse>;
