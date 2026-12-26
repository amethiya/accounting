import { z } from 'zod';

import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * T-6502: the rules a company sets for each kind of entry. The registry below says which rules make sense for which
 * kind; the server enforces them when an entry is posted, issued or sent for review, and drafts are always kept.
 */
export const ruleLevel = z.enum(['allow', 'warn', 'stop']);
export type RuleLevel = z.infer<typeof ruleLevel>;

export const NARRATION_TEMPLATE_MAX = 200;

export const entryRules = z
  .object({
    /** The entry needs a narration (the notes of a bill). */
    narrationRequired: z.boolean(),
    /** Used when the narration is left empty. `{party}`, `{reference}` and `{date}` are filled in. */
    narrationText: z
      .string()
      .max(NARRATION_TEMPLATE_MAX, VALIDATION_CODES.TOO_LONG)
      .nullable()
      .transform((v) => (v === null || v.trim() === '' ? null : v.trim())),
    /** Enter in the narration box moves on instead of starting a new line. */
    narrationEnter: z.boolean(),
    referenceRequired: z.boolean(),
    negativeStock: ruleLevel,
    creditLimit: ruleLevel,
    overdue: ruleLevel,
    /** The rate typed is not the rate set on the item. */
    priceChange: ruleLevel,
    /** Fill the rate with what this customer or supplier paid last time, when there is one. */
    lastRate: z.boolean(),
    printAfterSave: z.boolean(),
  })
  .strict();
export type EntryRules = z.infer<typeof entryRules>;
export type EntryRuleKey = keyof EntryRules;

/** What a company that never opened this screen gets: the way the app has always worked, plus a word about overdue bills. */
export const DEFAULT_ENTRY_RULES: EntryRules = {
  narrationRequired: false,
  narrationText: null,
  narrationEnter: false,
  referenceRequired: false,
  negativeStock: 'warn',
  creditLimit: 'warn',
  overdue: 'warn',
  priceChange: 'allow',
  lastRate: false,
  printAfterSave: false,
};

const NARRATION = ['narrationRequired', 'narrationText', 'narrationEnter'] as const;

export const ENTRY_RULE_TYPES = {
  sales_invoice: [...NARRATION, 'referenceRequired', 'negativeStock', 'creditLimit', 'overdue', 'priceChange', 'lastRate', 'printAfterSave'],
  quotation: [...NARRATION, 'referenceRequired', 'priceChange', 'lastRate', 'printAfterSave'],
  proforma_invoice: [...NARRATION, 'referenceRequired', 'priceChange', 'lastRate', 'printAfterSave'],
  sales_order: [...NARRATION, 'referenceRequired', 'overdue', 'priceChange', 'lastRate', 'printAfterSave'],
  delivery_challan: [...NARRATION, 'referenceRequired', 'negativeStock', 'overdue', 'priceChange', 'lastRate', 'printAfterSave'],
  credit_note: [...NARRATION, 'printAfterSave'],
  purchase_bill: [...NARRATION, 'priceChange', 'lastRate', 'printAfterSave'],
  purchase_order: [...NARRATION, 'priceChange', 'lastRate', 'printAfterSave'],
  debit_note: [...NARRATION, 'negativeStock', 'printAfterSave'],
  expense: [...NARRATION, 'referenceRequired'],
  receipt: [...NARRATION, 'referenceRequired', 'printAfterSave'],
  payment: [...NARRATION, 'referenceRequired', 'printAfterSave'],
  contra: [...NARRATION, 'referenceRequired', 'printAfterSave'],
  manual_voucher: [...NARRATION, 'referenceRequired', 'printAfterSave'],
} as const satisfies Record<string, readonly EntryRuleKey[]>;

export type EntryRuleType = keyof typeof ENTRY_RULE_TYPES;
export const ENTRY_RULE_TYPE_KEYS = Object.keys(ENTRY_RULE_TYPES) as [EntryRuleType, ...EntryRuleType[]];
export const entryRuleType = z.enum(ENTRY_RULE_TYPE_KEYS);

/** Every kind of entry with its rules in force. */
export type EntryRulesView = Record<EntryRuleType, EntryRules>;
export const entryRulesView = z.object(Object.fromEntries(ENTRY_RULE_TYPE_KEYS.map((k) => [k, entryRules])) as Record<EntryRuleType, typeof entryRules>);

export const putEntryRulesBody = z
  .object({ expectedVersion: z.number().int().min(1), rules: z.record(entryRuleType, entryRules.partial().strict()) })
  .strict();
export type PutEntryRulesBody = z.infer<typeof putEntryRulesBody>;

/** Fills in what is stored over the defaults, and drops a rule that does not belong to the kind of entry. */
export function resolveEntryRules(stored: unknown): EntryRulesView {
  const saved = (typeof stored === 'object' && stored !== null ? stored : {}) as Record<string, unknown>;
  const out = {} as EntryRulesView;
  for (const type of ENTRY_RULE_TYPE_KEYS) {
    const own = (saved[type] ?? {}) as Record<string, unknown>;
    const allowed = Object.fromEntries((ENTRY_RULE_TYPES[type] as readonly EntryRuleKey[]).filter((k) => own[k] !== undefined).map((k) => [k, own[k]]));
    const parsed = entryRules.partial().safeParse(allowed);
    out[type] = { ...DEFAULT_ENTRY_RULES, ...(parsed.success ? (Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => v !== undefined)) as Partial<EntryRules>) : {}) };
  }
  return out;
}

/** The narration to store: what was typed, else the company's own text with its blanks filled in. */
export function narrationFor(rules: Pick<EntryRules, 'narrationText'>, typed: string | null | undefined, words: { party?: string | null | undefined; reference?: string | null | undefined; date: string }): string | null {
  if (typed && typed.trim()) return typed.trim();
  if (!rules.narrationText) return null;
  const date = words.date.split('-').reverse().join('-');
  const text = rules.narrationText
    .replace(/\{(party|reference|date)\}/g, (_, key: string) => (key === 'party' ? (words.party ?? '') : key === 'reference' ? (words.reference ?? '') : date))
    .replace(/\s+/g, ' ')
    .trim();
  return text || null;
}
