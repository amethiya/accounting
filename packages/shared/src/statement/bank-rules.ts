import { z } from 'zod';

import { bankRuleDirection, bankRuleText, paise } from './bank-rule-match.js';
import { statementTxnResponse } from './txns.js';
import { unsignedMoneyString } from '../masters/common.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/** T-5501 - bank rules: what the screen and the server send each other. The matching itself is in `bank-rule-match.ts`. */

const uuid = z.string().uuid();

const amount = unsignedMoneyString.nullable().default(null);
const inOrder = (b: { amountMin?: string | null | undefined; amountMax?: string | null | undefined }): boolean =>
  !b.amountMin || !b.amountMax || paise(b.amountMin) <= paise(b.amountMax);
const RANGE = { message: VALIDATION_CODES.FORMAT_INVALID, path: ['amountMax'] };

const condition = z.object({
  matchText: bankRuleText,
  direction: bankRuleDirection.default('any'),
  bankAccountId: uuid.nullable().default(null),
  amountMin: amount,
  amountMax: amount,
});

/** Where matching lines go: an account in the books, a customer or supplier, or a name already in the statement list. */
export const bankRuleTarget = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('ledger'), id: uuid }),
  z.object({ kind: z.literal('party'), id: uuid }),
  z.object({ kind: z.literal('statement_party'), id: uuid }),
]);
export type BankRuleTarget = z.infer<typeof bankRuleTarget>;

export const saveBankRuleBody = condition.extend({
  target: bankRuleTarget,
  /** Also fill the lines that are waiting now. */
  applyNow: z.boolean().default(false),
}).refine(inOrder, RANGE);
export type SaveBankRuleBody = z.infer<typeof saveBankRuleBody>;

export const previewBankRuleBody = condition.refine(inOrder, RANGE);
export type PreviewBankRuleBody = z.infer<typeof previewBankRuleBody>;

export const setBankRuleStatusBody = z.object({ status: z.enum(['active', 'paused']) }).strict();
export type SetBankRuleStatusBody = z.infer<typeof setBankRuleStatusBody>;

export const bankRuleResponse = z.object({
  id: uuid,
  matchText: z.string(),
  direction: bankRuleDirection,
  bankAccount: z.object({ id: uuid, name: z.string() }).nullable(),
  amountMin: z.string().nullable(),
  amountMax: z.string().nullable(),
  status: z.enum(['active', 'paused']),
  statementParty: z.object({ id: uuid, name: z.string() }),
  /** Where the money goes in the books. Null when the link was taken away: the rule then fills nothing. */
  goesTo: z.object({ kind: z.enum(['ledger', 'party']), id: uuid, name: z.string() }).nullable(),
  filledCount: z.number().int(),
  lastFilledOn: z.string().nullable(),
  createdAt: z.string(),
});
export type BankRuleResponse = z.infer<typeof bankRuleResponse>;
export const bankRulesResponse = z.object({ items: z.array(bankRuleResponse) });

export const saveBankRuleResult = z.object({ rule: bankRuleResponse, filled: z.number().int() });
export type SaveBankRuleResult = z.infer<typeof saveBankRuleResult>;
export const applyBankRulesResult = z.object({ filled: z.number().int() });
export type ApplyBankRulesResult = z.infer<typeof applyBankRulesResult>;

export const previewBankRuleResult = z.object({
  count: z.number().int(),
  samples: z.array(statementTxnResponse.pick({ id: true, txnDate: true, narration: true, debit: true, credit: true })),
});
export type PreviewBankRuleResult = z.infer<typeof previewBankRuleResult>;
