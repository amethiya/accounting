import { z } from 'zod';

import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * T-5501 - bank rules: "a line that says UPI RAMESH is rent". Plain word matching, never a guess. The same functions
 * run on the server (filling lines in) and on the screen (suggesting the words), so both always agree.
 */

export const BANK_RULE_DIRECTIONS = ['any', 'debit', 'credit'] as const;
export const bankRuleDirection = z.enum(BANK_RULE_DIRECTIONS);
export type BankRuleDirection = (typeof BANK_RULE_DIRECTIONS)[number];

export const BANK_RULE_TEXT_MAX = 80;

// ---------------------------------------------------------------- matching

/** Letters and numbers only, upper case: "UPI/DR/512/Ramesh-Kumar" gives UPI, DR, 512, RAMESH, KUMAR. */
export function bankRuleWords(text: string): string[] {
  return text
    .normalize('NFKC')
    .toUpperCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((w) => w !== '');
}

/** The same words in any order and number make the same rule. */
export const bankRuleKey = (text: string): string => [...new Set(bankRuleWords(text))].sort().join(' ');

export interface BankRuleCondition {
  matchText: string;
  direction: BankRuleDirection;
  bankAccountId: string | null;
  amountMin: string | null;
  amountMax: string | null;
}

export interface BankRuleLine {
  bankAccountId: string;
  narration: string;
  reference: string | null;
  /** The name read from the line, when there is one. */
  partyRaw: string | null;
  debit: string | null;
  credit: string | null;
}

/** Whole paise, so amounts compare without floating point. */
export const paise = (v: string): bigint => {
  const [whole = '0', part = ''] = v.split('.');
  return BigInt(whole) * 100n + BigInt(part.padEnd(2, '0').slice(0, 2));
};

export interface PreparedBankRule extends BankRuleCondition {
  id: string;
  statementPartyId: string;
}

/** Every word of the rule is on the line as a whole word, and the other conditions hold. */
function fits(rule: BankRuleCondition, ruleWords: readonly string[], line: BankRuleLine, lineWords: ReadonlySet<string>): boolean {
  if (ruleWords.length === 0 || !ruleWords.every((w) => lineWords.has(w))) return false;
  if (rule.direction === 'debit' && line.debit === null) return false;
  if (rule.direction === 'credit' && line.credit === null) return false;
  if (rule.bankAccountId !== null && rule.bankAccountId !== line.bankAccountId) return false;
  const amount = paise(line.debit ?? line.credit ?? '0');
  if (rule.amountMin !== null && amount < paise(rule.amountMin)) return false;
  return rule.amountMax === null || amount <= paise(rule.amountMax);
}

const wordsOfLine = (line: BankRuleLine): ReadonlySet<string> => new Set(bankRuleWords(`${line.narration} ${line.reference ?? ''} ${line.partyRaw ?? ''}`));

/** More words first, then the more exact of the other conditions. */
const weightOf = (rule: BankRuleCondition, words: number): number =>
  words * 10 + (rule.amountMin !== null || rule.amountMax !== null ? 4 : 0) + (rule.bankAccountId !== null ? 2 : 0) + (rule.direction !== 'any' ? 1 : 0);

/**
 * Finds the rule for a line. The most exact rule wins; when two equally exact rules point to different places the line
 * is left for a person, because money must never go to a guess.
 */
export function bankRuleMatcher(rules: readonly PreparedBankRule[]): (line: BankRuleLine) => PreparedBankRule | null {
  const prepared = rules
    .map((rule) => {
      const words = [...new Set(bankRuleWords(rule.matchText))];
      return { rule, words, weight: weightOf(rule, words.length) };
    })
    .sort((a, b) => b.weight - a.weight);
  return (line) => {
    const lineWords = wordsOfLine(line);
    const hits = prepared.filter((p) => fits(p.rule, p.words, line, lineWords));
    const best = hits[0];
    if (!best) return null;
    const rivals = hits.filter((h) => h.weight === best.weight);
    return rivals.every((h) => h.rule.statementPartyId === best.rule.statementPartyId) ? best.rule : null;
  };
}

/** Words that say how the money moved, not who it went to. */
const PAYMENT_WORDS = new Set(
  'UPI NEFT IMPS RTGS NACH ACH ECS ATM POS INB MB MOB BIL ONL DR CR TO BY FROM THE AND FOR TRF TFR TRANSFER PAYMENT PAY PAID P2A P2M P2P REF NO TXN CHQ CHEQUE CLG BANK LTD PVT SENT USING VIA'.split(' '),
);

/** The words to remember for these lines: the name on them, or the words they all share. Empty when nothing useful is shared. */
export function suggestBankRuleText(lines: ReadonlyArray<Pick<BankRuleLine, 'narration' | 'reference' | 'partyRaw'>>): string {
  const [first, ...rest] = lines;
  if (!first) return '';
  const sharedOf = (words: string[], textOf: (l: (typeof lines)[number]) => string): string[] => {
    const others = rest.map((l) => new Set(bankRuleWords(textOf(l))));
    return [...new Set(words)].filter((w) => w.length > 2 && !/\d/.test(w) && !PAYMENT_WORDS.has(w) && others.every((o) => o.has(w)));
  };
  const whole = (l: (typeof lines)[number]): string => `${l.narration} ${l.partyRaw ?? ''}`;
  const named = first.partyRaw ? sharedOf(bankRuleWords(first.partyRaw), whole) : [];
  const words = named.length > 0 ? named : sharedOf(bankRuleWords(first.narration), whole);
  return words.slice(0, 4).join(' ').slice(0, BANK_RULE_TEXT_MAX);
}

// ---------------------------------------------------------------- words to look for

export const bankRuleText = z
  .string()
  .trim()
  .min(1)
  .max(BANK_RULE_TEXT_MAX)
  // One short word such as "TO" would catch nearly every line.
  .refine((v) => bankRuleWords(v).join('').length >= 3, VALIDATION_CODES.FORMAT_INVALID);

/** Sent with "Add against party" to remember the choice. */
export const rememberBankRule = z.object({ matchText: bankRuleText, direction: bankRuleDirection.default('any') });
export type RememberBankRule = z.infer<typeof rememberBankRule>;
