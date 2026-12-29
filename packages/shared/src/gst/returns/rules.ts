import { z } from 'zod';

import { isoDate } from '../../parser-contract.js';

/**
 * T-1901 D1/D2 (Q-GST-18 A): the statutory numbers that change by notification, kept as effective-dated platform data.
 * The registry below fixes WHICH keys exist and how each value is typed; the values live in `gst_rules`.
 */
export type GstRuleKind = 'money' | 'integer' | 'monthDay' | 'text';

export interface GstRuleDef {
  key: string;
  kind: GstRuleKind;
  min?: number;
  max?: number;
  /** A text value must match this. */
  pattern?: string;
}

export const GST_RULE_DEFS = [
  { key: 'b2cl_invoice_threshold', kind: 'money' },
  { key: 'credit_note_deadline', kind: 'monthDay' },
  { key: 'itc_deadline', kind: 'monthDay' },
  { key: 'hsn_min_digits_upto_5cr', kind: 'integer', min: 2, max: 8 },
  { key: 'hsn_min_digits_above_5cr', kind: 'integer', min: 2, max: 8 },
  { key: 'itc_match_tolerance', kind: 'money' },
  { key: 'gstr1_offline_schema_version', kind: 'text', pattern: '^[A-Za-z0-9._-]{1,40}$' },
  { key: 'hsn_b2b_b2c_split_from', kind: 'text', pattern: '^\\d{4}-(0[1-9]|1[0-2])$' },
  // T-1908 D6: day of the month after the period by which the return is due.
  { key: 'gstr1_due_day_monthly', kind: 'integer', min: 1, max: 28 },
  { key: 'gstr1_due_day_quarterly', kind: 'integer', min: 1, max: 28 },
  { key: 'gstr3b_due_day_monthly', kind: 'integer', min: 1, max: 28 },
  { key: 'gstr3b_due_day_quarterly', kind: 'integer', min: 1, max: 28 },
  // T-5803: the yearly return. Resolved as of the last day of the year it is for; the due day falls in the next calendar year.
  { key: 'gstr9_due', kind: 'monthDay' },
  { key: 'gstr9_turnover_limit', kind: 'money' },
  { key: 'gstr9c_turnover_limit', kind: 'money' },
  // T-6706: goods worth more than this need an e-way bill. A state may set its own limit for goods that stay inside it.
  { key: 'eway_bill_threshold', kind: 'money' },
  // T-7102: who must make e-invoices, how soon the larger ones must, and how long one can be cancelled.
  { key: 'einvoice_turnover_limit', kind: 'money' },
  { key: 'einvoice_late_turnover', kind: 'money' },
  { key: 'einvoice_late_days', kind: 'integer', min: 1, max: 365 },
  { key: 'einvoice_cancel_hours', kind: 'integer', min: 1, max: 720 },
] as const satisfies readonly GstRuleDef[];

export const GST_RULE_KEYS = GST_RULE_DEFS.map((d) => d.key) as unknown as readonly [
  (typeof GST_RULE_DEFS)[number]['key'],
  ...(typeof GST_RULE_DEFS)[number]['key'][],
];
export const gstRuleKey = z.enum(GST_RULE_KEYS);
export type GstRuleKey = z.infer<typeof gstRuleKey>;

export function gstRuleDef(key: string): GstRuleDef | undefined {
  return (GST_RULE_DEFS as readonly GstRuleDef[]).find((d) => d.key === key);
}

const MONTH_DAY_RE = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Is `value` acceptable for a rule of this definition's kind? */
export function isValidGstRuleValue(def: GstRuleDef, value: string): boolean {
  switch (def.kind) {
    case 'money':
      return /^\d{1,13}(\.\d{1,2})?$/.test(value);
    case 'integer': {
      if (!/^\d{1,3}$/.test(value)) return false;
      const n = Number(value);
      return n >= (def.min ?? 0) && n <= (def.max ?? 999);
    }
    case 'monthDay': {
      const m = MONTH_DAY_RE.exec(value);
      return m !== null && Number(m[2]) <= DAYS_IN_MONTH[Number(m[1]) - 1]!;
    }
    case 'text':
      return value.length >= 1 && value.length <= 40 && (def.pattern === undefined || new RegExp(def.pattern).test(value));
  }
}

/** The stored form: a money value always carries two decimals (`"250000.00"`), an integer has no leading zeros. */
export function normalizeGstRuleValue(def: GstRuleDef, value: string): string {
  if (def.kind === 'money') {
    const [whole = '0', frac = ''] = value.split('.');
    return `${whole.replace(/^0+(?=\d)/, '')}.${frac.padEnd(2, '0')}`;
  }
  if (def.kind === 'integer') return String(Number(value));
  return value;
}

export const gstRuleView = z.object({
  key: z.string(),
  effectiveFrom: isoDate,
  value: z.string(),
  note: z.string(),
  createdBy: z.object({ id: z.string().uuid(), name: z.string() }),
  createdAt: z.string(),
});
export type GstRuleView = z.infer<typeof gstRuleView>;

export const gstRulesResponse = z.object({
  rules: z.array(z.object({ key: z.string(), current: gstRuleView, history: z.array(gstRuleView) })),
});
export type GstRulesResponse = z.infer<typeof gstRulesResponse>;

export const addGstRuleBody = z.object({
  key: z.string().trim().min(1),
  effectiveFrom: isoDate,
  value: z.string().trim().min(1).max(40),
  note: z.string().trim().min(3).max(300),
});
export type AddGstRuleBody = z.infer<typeof addGstRuleBody>;

/** `GET /gst/rules`: the resolved values only. */
export const gstRulesAsOfQuery = z.object({ asOf: isoDate.optional() });
export type GstRulesAsOfQuery = z.infer<typeof gstRulesAsOfQuery>;
export const gstRulesAsOfResponse = z.object({ asOf: isoDate, values: z.record(z.string(), z.string()) });
export type GstRulesAsOfResponse = z.infer<typeof gstRulesAsOfResponse>;
