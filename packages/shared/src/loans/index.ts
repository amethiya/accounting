import { z } from 'zod';

import { isoDay, moneyOrZero, optionalId, optionalText, percentString, positiveMoney, recordListQuery, recordName, recordVersion, refView } from '../module-common/index.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/** `business` posts to the books; `personal` is only followed here, for advice, and never makes an accounting entry. */
export const loanKind = z.enum(['business', 'personal']);
export type LoanKind = z.infer<typeof loanKind>;
export const loanStatus = z.enum(['active', 'closed']);
export type LoanStatus = z.infer<typeof loanStatus>;

const months = z.number({ invalid_type_error: VALIDATION_CODES.REQUIRED }).int().min(1, VALIDATION_CODES.TOO_SMALL).max(600, VALIDATION_CODES.TOO_LARGE);
const optionalMoney = positiveMoney.nullable().default(null);

export const loanBody = z
  .object({
    name: recordName(120),
    kind: loanKind,
    lenderId: optionalId,
    accountNumber: optionalText(60),
    /** The amount borrowed, or what is still to be paid for a loan that started before it was entered here. */
    principal: positiveMoney,
    annualRate: percentString,
    months,
    /** Blank works the instalment out on the reducing balance. */
    emi: optionalMoney,
    startDate: isoDay,
    firstDueDate: isoDay,
    secured: z.boolean().default(true),
    /** The loan's own account; blank creates one with the loan's name. Business loans only. */
    ledgerId: optionalId,
    /** Set when the money came in now: posts the receipt into this bank or cash account. */
    receivedInLedgerId: optionalId,
    notes: optionalText(1000),
  })
  .strict()
  .superRefine((v, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
    if (v.firstDueDate < v.startDate) issue('firstDueDate', VALIDATION_CODES.DATE_RANGE_INVALID);
    if (v.kind === 'personal' && v.ledgerId !== null) issue('ledgerId', VALIDATION_CODES.NOT_ALLOWED);
    if (v.kind === 'personal' && v.receivedInLedgerId !== null) issue('receivedInLedgerId', VALIDATION_CODES.NOT_ALLOWED);
  });
export type LoanBody = z.infer<typeof loanBody>;
export const loanUpdateBody = z
  .object({ name: recordName(120), lenderId: optionalId, accountNumber: optionalText(60), notes: optionalText(1000), version: recordVersion })
  .strict();
export type LoanUpdateBody = z.infer<typeof loanUpdateBody>;

export const loanListQuery = recordListQuery.extend({ status: z.enum(['active', 'closed', 'all']).default('active') });
export type LoanListQuery = z.infer<typeof loanListQuery>;

export const loanView = z.object({
  id: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  kind: loanKind,
  status: loanStatus,
  lender: refView.nullable(),
  principal: z.string(),
  annualRate: z.string(),
  emi: z.string(),
  outstanding: z.string(),
  paidCount: z.number().int(),
  nextDueDate: z.string().nullable(),
  version: z.number().int(),
});
export type LoanView = z.infer<typeof loanView>;

export const loanInstalment = z.object({ number: z.number().int(), dueDate: z.string(), opening: z.string(), interest: z.string(), principal: z.string(), amount: z.string(), closing: z.string() });
export type LoanInstalment = z.infer<typeof loanInstalment>;

export const repaymentKind = z.enum(['emi', 'prepayment']);
export type RepaymentKind = z.infer<typeof repaymentKind>;
export const loanRepaymentView = z.object({
  id: z.string().uuid(),
  kind: repaymentKind,
  number: z.number().int().nullable(),
  date: z.string(),
  principal: z.string(),
  interest: z.string(),
  charges: z.string(),
  total: z.string(),
  outstandingAfter: z.string(),
  voucherId: z.string().uuid().nullable(),
  canUndo: z.boolean(),
});
export type LoanRepaymentView = z.infer<typeof loanRepaymentView>;

export const loanRateChangeView = z.object({ id: z.string().uuid(), effectiveOn: z.string(), oldRate: z.string(), newRate: z.string(), oldEmi: z.string(), newEmi: z.string() });
export const loanDetail = loanView.extend({
  accountNumber: z.string().nullable(),
  months: z.number().int(),
  startDate: z.string(),
  firstDueDate: z.string(),
  ledger: refView.nullable(),
  receiptVoucherId: z.string().uuid().nullable(),
  notes: z.string().nullable(),
  repayments: z.array(loanRepaymentView),
  rateChanges: z.array(loanRateChangeView),
  /** The instalments still to come, worked out from today's balance, rate and instalment. */
  upcoming: z.array(loanInstalment),
  interestPaid: z.string(),
  interestToCome: z.string(),
});
export type LoanDetail = z.infer<typeof loanDetail>;

export const loanRepaymentBody = z
  .object({
    kind: repaymentKind,
    date: isoDay,
    principal: moneyOrZero,
    interest: moneyOrZero,
    /** Late fee, prepayment fee and the like. */
    charges: moneyOrZero,
    /** The bank or cash account it was paid from. Needed for a business loan. */
    paidFromLedgerId: optionalId,
    /** After an early payment: keep the instalment and finish sooner, or keep the months and pay less each time. */
    afterPrepayment: z.enum(['shorter', 'smaller']).default('shorter'),
    version: recordVersion,
  })
  .strict()
  .superRefine((v, ctx) => {
    if (Number(v.principal) + Number(v.interest) <= 0) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['principal'], message: VALIDATION_CODES.REQUIRED });
  });
export type LoanRepaymentBody = z.infer<typeof loanRepaymentBody>;

export const loanRateBody = z.object({ effectiveOn: isoDay, annualRate: percentString, emi: optionalMoney, version: recordVersion }).strict();
export type LoanRateBody = z.infer<typeof loanRateBody>;

export const loanDueView = z.object({ loanId: z.string().uuid(), code: z.string(), name: z.string(), dueDate: z.string(), amount: z.string(), interest: z.string(), principal: z.string(), overdue: z.boolean() });
export const loanSummary = z.object({
  activeCount: z.number().int(),
  outstanding: z.string(),
  dueIn30Days: z.string(),
  overdueCount: z.number().int(),
  upcoming: z.array(loanDueView),
});
export type LoanSummary = z.infer<typeof loanSummary>;

export const loanInterestQuery = z.object({ fyStart: isoDay.optional() });
export const loanInterestReport = z.object({
  fyStart: z.string(),
  fyEnd: z.string(),
  rows: z.array(
    z.object({ id: z.string().uuid(), code: z.string(), name: z.string(), kind: loanKind, opening: z.string(), borrowed: z.string(), principalPaid: z.string(), interestPaid: z.string(), chargesPaid: z.string(), closing: z.string() }),
  ),
  totalInterest: z.string(),
});
export type LoanInterestReport = z.infer<typeof loanInterestReport>;
