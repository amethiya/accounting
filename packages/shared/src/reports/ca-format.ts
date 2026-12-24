import { z } from 'zod';

import { reportMeta } from './common.js';
import { ledgerNature } from '../masters/ledger-groups.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * T-5801 - the balance sheet in the layout of ICAI's Guidance Note on Financial Statements of Non-Corporate Entities
 * (August 2023): owners' funds and liabilities above assets, each split into non-current and current, a note number
 * beside every line, and last year beside this year. Money is a decimal string, positive on the line's own side.
 */
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, VALIDATION_CODES.DATE_INVALID);

/** The lines of the layout, in its order. `side` is the side a positive amount sits on. */
export const CA_FORMAT_SECTIONS = [
  { key: 'owners_funds', side: 'liability', heads: ['owners_capital', 'owners_current', 'reserves_surplus'] },
  {
    key: 'non_current_liabilities',
    side: 'liability',
    heads: ['long_term_borrowings', 'deferred_tax_liability', 'other_long_term_liabilities', 'long_term_provisions'],
  },
  { key: 'current_liabilities', side: 'liability', heads: ['short_term_borrowings', 'trade_payables', 'other_current_liabilities', 'short_term_provisions'] },
  {
    key: 'non_current_assets',
    side: 'asset',
    heads: [
      'property_plant_equipment',
      'intangible_assets',
      'capital_work_in_progress',
      'intangibles_under_development',
      'non_current_investments',
      'deferred_tax_asset',
      'long_term_loans_advances',
      'other_non_current_assets',
    ],
  },
  {
    key: 'current_assets',
    side: 'asset',
    heads: ['current_investments', 'inventories', 'trade_receivables', 'cash_bank', 'short_term_loans_advances', 'other_current_assets'],
  },
] as const;
export type CaFormatSectionKey = (typeof CA_FORMAT_SECTIONS)[number]['key'];
export type CaFormatHead = (typeof CA_FORMAT_SECTIONS)[number]['heads'][number];
export type CaFormatSide = 'asset' | 'liability';

export const CA_FORMAT_HEADS = CA_FORMAT_SECTIONS.flatMap((s) => [...s.heads]) as [CaFormatHead, ...CaFormatHead[]];
export const caFormatHead = z.enum(CA_FORMAT_HEADS);

const SIDE_OF = new Map<CaFormatHead, CaFormatSide>(CA_FORMAT_SECTIONS.flatMap((s) => s.heads.map((h) => [h as CaFormatHead, s.side] as const)));
export const caFormatSideOf = (head: CaFormatHead): CaFormatSide => SIDE_OF.get(head)!;

/** The notes a person writes; every other note is worked out from the books. */
export const CA_FORMAT_TEXTS = ['policies', 'borrowings', 'msme', 'contingent', 'other'] as const;
export type CaFormatTextKey = (typeof CA_FORMAT_TEXTS)[number];
export const CA_FORMAT_TEXT_MAX = 4000;

export const caBalanceSheetQuery = z.object({ asOf: isoDate });
export type CaBalanceSheetQuery = z.infer<typeof caBalanceSheetQuery>;

const amounts = z.array(z.string().nullable());

export const caFormatLine = z.object({
  head: caFormatHead,
  noteNo: z.number().int(),
  amounts: z.array(z.string()),
});
export type CaFormatLine = z.infer<typeof caFormatLine>;

export const caFormatNoteRow = z.object({
  /** `heading` has no amounts of its own; `total` ends the note. */
  kind: z.enum(['heading', 'row', 'total']),
  depth: z.number().int(),
  /** A ledger's name, or a label the web and the exports translate (`caFormat.row.<labelKey>`). */
  name: z.string().nullable(),
  labelKey: z.string().nullable(),
  /** An owner's share of the profit as a percent, else null. */
  percent: z.string().nullable(),
  /** Null where the books cannot say (last year taken from opening balances has no movements). */
  amounts,
});
export type CaFormatNoteRow = z.infer<typeof caFormatNoteRow>;

export const caFormatText = z.object({
  key: z.enum(CA_FORMAT_TEXTS),
  text: z.string(),
  /** Version of this year's text; null when nothing is saved for this year yet. */
  version: z.number().int().nullable(),
  /** The year the text was carried forward from, when it is not this year's. */
  carriedFrom: z.string().nullable(),
});
export type CaFormatText = z.infer<typeof caFormatText>;

export const caFormatNote = z.object({
  no: z.number().int(),
  /** The line this note explains; null for the notes that are only text. */
  head: caFormatHead.nullable(),
  textKey: z.enum(CA_FORMAT_TEXTS).nullable(),
  rows: z.array(caFormatNoteRow),
});
export type CaFormatNote = z.infer<typeof caFormatNote>;

export const caFormatLedger = z.object({
  ledgerId: z.string().uuid(),
  name: z.string(),
  groupName: z.string(),
  nature: ledgerNature,
  /** The line it is shown under in the first column. */
  head: caFormatHead,
  /** True when a person chose the line. */
  chosen: z.boolean(),
  amounts: z.array(z.string()),
});
export type CaFormatLedger = z.infer<typeof caFormatLedger>;

/** What a CA should look at before using the statement. */
export const CA_FORMAT_CHECKS = [
  'entity_company',
  'entity_llp',
  'entity_missing',
  'opening_difference',
  'suspense',
  'profit_not_transferred',
  'year_not_over',
  'previous_from_openings',
  'capital_unclear',
  'negative_line',
  'other_side',
  'receivables_age_unknown',
  'policies_missing',
  'borrowings_missing',
  'msme_missing',
  'contingent_missing',
] as const;
export type CaFormatCheckCode = (typeof CA_FORMAT_CHECKS)[number];

export const caFormatCheck = z.object({
  code: z.enum(CA_FORMAT_CHECKS),
  /** Ledgers it is about, at most five; `count` is how many there are. */
  names: z.array(z.string()),
  heads: z.array(caFormatHead),
  count: z.number().int(),
});
export type CaFormatCheck = z.infer<typeof caFormatCheck>;

export const caBalanceSheetResponse = z.object({
  meta: reportMeta,
  financialYear: z.object({ label: z.string(), startDate: z.string(), endDate: z.string() }),
  /** One column, or two when the books know last year. `opening`: last year is the opening balances of the first year. */
  columns: z.array(z.object({ key: z.enum(['asOf', 'previous']), asOf: z.string(), basis: z.enum(['books', 'opening']) })),
  lines: z.array(caFormatLine),
  sectionTotals: z.record(z.string(), z.array(z.string())),
  totals: z.object({ liabilities: z.array(z.string()), assets: z.array(z.string()) }),
  balanced: z.boolean(),
  notes: z.array(caFormatNote),
  texts: z.array(caFormatText),
  ledgers: z.array(caFormatLedger),
  checks: z.array(caFormatCheck),
});
export type CaBalanceSheetResponse = z.infer<typeof caBalanceSheetResponse>;

/** `PUT /reports/balance-sheet-ca/heads`: null puts the ledger back where its group belongs. */
export const caFormatHeadBody = z.object({ ledgerId: z.string().uuid(), head: caFormatHead.nullable() }).strict();
export type CaFormatHeadBody = z.infer<typeof caFormatHeadBody>;

/** `PUT /reports/balance-sheet-ca/notes`: the text of one note for the financial year that holds `asOf`. */
export const caFormatNoteBody = z
  .object({
    asOf: isoDate,
    key: z.enum(CA_FORMAT_TEXTS),
    text: z.string().trim().max(CA_FORMAT_TEXT_MAX, VALIDATION_CODES.TOO_LONG),
    expectedVersion: z.number().int().positive().nullable(),
  })
  .strict();
export type CaFormatNoteBody = z.infer<typeof caFormatNoteBody>;
