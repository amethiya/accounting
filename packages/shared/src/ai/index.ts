import { z } from 'zod';

import { monthPaperKind } from '../customer-portal/months.js';
import { clientHealthLevel } from '../dashboard/practice.js';
import { isoDate } from '../parser-contract.js';
import { USAGE_AREAS } from '../platform/usage-areas.js';
import { practiceClientSummaryRow } from '../practice/overview.js';

/**
 * M57: help from an outside AI. The platform's admin picks the AI company and enters its key; a customer's figures go out
 * only after that customer agreed; whatever comes back is a suggestion that a person accepts, never an entry by itself.
 */

// ---------------------------------------------------------------- what it can do

export const AI_FEATURES = ['bill_read', 'statement_read', 'bank_lines', 'books_check', 'client_question', 'reminder_text', 'photo_check', 'business_note', 'sale_words', 'improve_note'] as const;
export const aiFeature = z.enum(AI_FEATURES);
export type AiFeature = z.infer<typeof aiFeature>;

/** `small`: the cheap model. `reading`: the more careful one, for papers and for checking the books. */
export const AI_TIERS = ['small', 'reading'] as const;
export type AiTier = (typeof AI_TIERS)[number];

// ---------------------------------------------------------------- the AI company (admin portal)

/** `bedrock_in`: Claude on Amazon's servers inside India. `other`: any company that speaks the ChatGPT way, at its own address. */
export const AI_PROVIDERS = ['claude', 'bedrock_in', 'openai', 'gemini', 'other'] as const;
export const aiProvider = z.enum(AI_PROVIDERS);
export type AiProvider = z.infer<typeof aiProvider>;

const price = z.string().trim().regex(/^\d{1,5}(\.\d{1,4})?$/);
const rupees = z.string().trim().regex(/^\d{1,9}(\.\d{1,2})?$/);

/** What one model is called and what it costs in US dollars per million tokens, as AI companies print it. */
export const aiModel = z.object({ name: z.string().trim().min(1).max(200).regex(/^[\w.:/@-]+$/), priceIn: price, priceOut: price }).strict();
export type AiModel = z.infer<typeof aiModel>;

/** Suggested models with their printed prices, looked up in December 2026. The admin can change every value. */
export const AI_PRESETS: Record<Exclude<AiProvider, 'other'>, Record<AiTier, AiModel>> = {
  claude: { small: { name: 'claude-haiku-5-5', priceIn: '0.10', priceOut: '0.50' }, reading: { name: 'claude-sonnet-5-6', priceIn: '2', priceOut: '10' } },
  bedrock_in: { small: { name: 'in.anthropic.claude-haiku-5-5', priceIn: '0.10', priceOut: '0.50' }, reading: { name: 'in.anthropic.claude-haiku-5-5', priceIn: '0.10', priceOut: '0.50' } },
  openai: { small: { name: 'gpt-6-luna', priceIn: '0.10', priceOut: '0.50' }, reading: { name: 'gpt-6-luna', priceIn: '0.10', priceOut: '0.50' } },
  gemini: { small: { name: 'gemini-3.1-flash-lite', priceIn: '0.25', priceOut: '1.50' }, reading: { name: 'gemini-3.8-flash', priceIn: '1.50', priceOut: '7.50' } },
};
export const AI_KEY_MAX = 500;

const settingsFields = {
  provider: aiProvider,
  /** Only for `other`: where its API is, up to and without `/chat/completions`. */
  baseUrl: z.string().trim().url().max(300).startsWith('https://').nullable(),
  small: aiModel,
  reading: aiModel,
  rupeesPerDollar: z.string().trim().regex(/^\d{1,4}(\.\d{1,2})?$/),
  /** All customers together, for one calendar month in India. */
  monthlyLimit: rupees,
  /** One customer, for one calendar month. */
  companyLimit: rupees,
};
export const aiSettingsBody = z.object({ version: z.number().int().min(1), ...settingsFields }).strict();
export type AiSettingsBody = z.infer<typeof aiSettingsBody>;

export const aiSettingsView = z.object({
  version: z.number().int(),
  on: z.boolean(),
  ...settingsFields,
  baseUrl: z.string().nullable(),
  /** The key itself is never shown again. */
  keyEnding: z.string().nullable(),
  /** The last try with the present settings and key. */
  tested: z.object({ at: z.string(), ok: z.boolean() }).nullable(),
});
export type AiSettingsView = z.infer<typeof aiSettingsView>;

export const aiKeyBody = z.object({ key: z.string().trim().min(8).max(AI_KEY_MAX).regex(/^[\x21-\x7e]+$/) }).strict();
export const aiSwitchBody = z.object({ on: z.boolean() }).strict();

/** Why an answer did not come. Each has its own words on screen. */
export const AI_PROBLEMS = ['off', 'not_agreed', 'limit', 'company_limit', 'key', 'model', 'credit', 'busy', 'unreachable', 'declined', 'unreadable', 'too_large', 'nothing', 'gone', 'unexpected'] as const;
export const aiProblem = z.enum(AI_PROBLEMS);
export type AiProblem = z.infer<typeof aiProblem>;

export const aiTestResult = z.object({ ok: z.boolean(), problem: aiProblem.nullable(), settings: aiSettingsView });
export type AiTestResult = z.infer<typeof aiTestResult>;

export const aiUsageView = z.object({
  /** YYYY-MM in India. */
  month: z.string(),
  spent: z.string(),
  limit: z.string(),
  asked: z.number().int(),
  failed: z.number().int(),
  companiesAgreed: z.number().int(),
  features: z.array(z.object({ feature: aiFeature, asked: z.number().int(), failed: z.number().int(), accepted: z.number().int(), dismissed: z.number().int(), cost: z.string() })),
  /** The customers that cost most. */
  companies: z.array(z.object({ id: z.string().uuid(), name: z.string(), asked: z.number().int(), cost: z.string() })),
});
export type AiUsageView = z.infer<typeof aiUsageView>;

// ---------------------------------------------------------------- one customer's agreement

export const aiStatus = z.object({
  /** The admin has switched AI on, with a key. */
  on: z.boolean(),
  /** The plan includes it. */
  inPlan: z.boolean(),
  /** Null outside a company. */
  company: z
    .object({
      agreed: z.boolean(),
      /** `owner`: someone of the business agreed. `firm`: the accountant holds their written permission. */
      by: z.enum(['owner', 'firm']).nullable(),
      name: z.string().nullable(),
      at: z.string().nullable(),
      canChange: z.boolean(),
      /** The caller is the accountant, so must say that the customer gave permission in writing. */
      needsWritten: z.boolean(),
    })
    .nullable(),
});
export type AiStatus = z.infer<typeof aiStatus>;
export const aiAgreementBody = z.discriminatedUnion('agreed', [z.object({ agreed: z.literal(true), written: z.boolean() }).strict(), z.object({ agreed: z.literal(false) }).strict()]);
export type AiAgreementBody = z.infer<typeof aiAgreementBody>;

// ---------------------------------------------------------------- one question and its answer

const ref = z.object({ id: z.string().uuid(), name: z.string() });
export const AI_LANGUAGES = ['en', 'hi'] as const;
export const aiLanguage = z.enum(AI_LANGUAGES);
export type AiLanguage = z.infer<typeof aiLanguage>;

/** A bill as read from a paper or from a sentence. `party` and `item` are matched on our side; null = pick it yourself. */
export const aiBillLine = z.object({
  text: z.string(),
  item: ref.nullable(),
  hsnCode: z.string(),
  quantity: z.string(),
  rate: z.string(),
  gstPercent: z.string(),
  taxRateId: z.string().uuid().nullable(),
});
export type AiBillLine = z.infer<typeof aiBillLine>;
export const aiBill = z.object({
  as: z.enum(['purchase', 'sale']),
  party: ref.nullable(),
  partyName: z.string(),
  partyGstin: z.string(),
  number: z.string(),
  date: isoDate.nullable(),
  total: z.string(),
  pricesIncludeTax: z.boolean(),
  lines: z.array(aiBillLine),
  /** What to look at twice. */
  check: z.array(z.enum(['party', 'number', 'date', 'items', 'total', 'hard_to_read'])),
});
export type AiBill = z.infer<typeof aiBill>;

export const aiBankLine = z.object({
  txnId: z.string().uuid(),
  date: isoDate,
  narration: z.string(),
  debit: z.string().nullable(),
  credit: z.string().nullable(),
  /** `name`: a name already used for bank lines. `party`: a customer or supplier. `ledger`: an account such as Bank charges. */
  to: z.object({ kind: z.enum(['name', 'party', 'ledger']), id: z.string().uuid(), name: z.string() }).nullable(),
  sure: z.boolean(),
});
export type AiBankLine = z.infer<typeof aiBankLine>;
export const aiBankLines = z.object({ lines: z.array(aiBankLine), /** Unplaced lines that did not fit in this round. */ left: z.number().int() });
export type AiBankLines = z.infer<typeof aiBankLines>;
export const applyAiBankLinesBody = z.object({ txnIds: z.array(z.string().uuid()).min(1).max(100) }).strict();
export const applyAiBankLinesResult = z.object({ placed: z.number().int() });

export const AI_FINDING_KINDS = ['same_bill_twice', 'wrong_tax_rate', 'odd_amount', 'wrong_place', 'missing', 'other'] as const;
export const aiBookEntry = z.object({ kind: z.enum(['sale', 'purchase', 'expense']), id: z.string().uuid(), number: z.string(), date: isoDate, party: z.string(), total: z.string() });
export type AiBookEntry = z.infer<typeof aiBookEntry>;
export const aiBooksCheck = z.object({
  from: isoDate,
  to: isoDate,
  looked: z.number().int(),
  /** More entries than one check can hold: only the first ones were looked at. */
  cut: z.boolean(),
  findings: z.array(z.object({ kind: z.enum(AI_FINDING_KINDS), text: z.string(), entries: z.array(aiBookEntry) })),
});
export type AiBooksCheck = z.infer<typeof aiBooksCheck>;

export const AI_QUESTION_FIELDS = ['health', 'gst_late', 'gst_not_filed', 'review_waiting', 'review_late', 'requests_open', 'requests_overdue', 'tasks_open', 'tasks_overdue', 'statement_problems', 'accounts_without_statement', 'days_since_statement', 'days_since_activity', 'year_open', 'staff'] as const;
/** The question, turned into a filter. It is run on our side over what the asker may see, so no customer's data leaves. */
export const aiClientFilter = z.object({
  understood: z.boolean(),
  papers: z.object({ period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), kind: monthPaperKind.nullable(), sent: z.boolean() }).nullable(),
  match: z.enum(['all', 'any']),
  conditions: z.array(z.object({ field: z.enum(AI_QUESTION_FIELDS), is: z.enum(['at_least', 'at_most', 'equals']), value: z.string() })),
  name: z.string(),
  sortBy: z.enum([...AI_QUESTION_FIELDS, 'name']),
  most: z.boolean(),
  limit: z.number().int().nullable(),
});
export type AiClientFilter = z.infer<typeof aiClientFilter>;
export const aiClientAnswer = z.object({
  filter: aiClientFilter,
  total: z.number().int(),
  rows: z.array(
    practiceClientSummaryRow.pick({ company: true }).extend({
      health: clientHealthLevel,
      /** The figures the question is about, in the order asked. */
      values: z.array(z.object({ field: z.enum([...AI_QUESTION_FIELDS, 'papers']), value: z.string() })),
    }),
  ),
});
export type AiClientAnswer = z.infer<typeof aiClientAnswer>;

export const AI_REMINDER_TONES = ['friendly', 'firm', 'final'] as const;
export const AI_REMINDER_LANGUAGES = ['en', 'hi', 'gu', 'mr', 'ta', 'te', 'kn', 'bn', 'pa'] as const;
export type AiReminderLanguage = (typeof AI_REMINDER_LANGUAGES)[number];
/** `{customer}`, `{company}` and `{amount}` are filled in on the screen, so none of them is sent out. */
export const aiReminderText = z.object({ subject: z.string(), body: z.string() });
export type AiReminderText = z.infer<typeof aiReminderText>;

export const AI_PHOTO_PROBLEMS = ['blurred', 'dark', 'cut_off', 'glare', 'not_a_paper', 'other_kind'] as const;
export const aiPhotoCheck = z.object({ ok: z.boolean(), problem: z.enum(AI_PHOTO_PROBLEMS).nullable() });
export type AiPhotoCheck = z.infer<typeof aiPhotoCheck>;

export const aiBusinessNote = z.object({ from: isoDate, to: isoDate, language: aiLanguage, lines: z.array(z.string()) });
export type AiBusinessNote = z.infer<typeof aiBusinessNote>;
export const aiImproveNote = z.object({ days: z.number().int(), points: z.array(z.object({ area: z.enum(USAGE_AREAS).nullable(), what: z.string(), why: z.string() })) });
export type AiImproveNote = z.infer<typeof aiImproveNote>;

const run = <F extends AiFeature, R extends z.ZodTypeAny>(feature: F, result: R) =>
  z.object({
    id: z.string().uuid(),
    feature: z.literal(feature),
    state: z.enum(['waiting', 'done', 'failed']),
    problem: aiProblem.nullable(),
    result: result.nullable(),
    decided: z.enum(['accepted', 'dismissed']).nullable(),
    createdAt: z.string(),
  });
export const aiRun = z.discriminatedUnion('feature', [
  run('bill_read', aiBill),
  run('sale_words', aiBill),
  run('statement_read', z.null()),
  run('bank_lines', aiBankLines),
  run('books_check', aiBooksCheck),
  run('client_question', aiClientFilter),
  run('reminder_text', aiReminderText),
  run('photo_check', aiPhotoCheck),
  run('business_note', aiBusinessNote),
  run('improve_note', aiImproveNote),
]);
export type AiRun = z.infer<typeof aiRun>;
export type AiRunOf<F extends AiFeature> = Extract<AiRun, { feature: F }>;
export const aiRunId = z.object({ id: z.string().uuid() });
export const aiDecisionBody = z.object({ decision: z.enum(['accepted', 'dismissed']) }).strict();

// ---------------------------------------------------------------- what is asked

export const AI_WORDS_MAX = 1000;
export const aiPaperBody = z.object({ uploadId: z.string().uuid() }).strict();
export const aiBankLinesBody = z.object({ uploadId: z.string().uuid().optional() }).strict();
export const aiBooksCheckBody = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), language: aiLanguage.default('en') }).strict();
export const aiQuestionBody = z.object({ question: z.string().trim().min(3).max(300) }).strict();
export const aiReminderBody = z.object({ tone: z.enum(AI_REMINDER_TONES), language: z.enum(AI_REMINDER_LANGUAGES) }).strict();
export const aiLanguageBody = z.object({ language: aiLanguage.default('en') }).strict();
export const aiSaleWordsBody = z.object({ words: z.string().trim().min(5).max(AI_WORDS_MAX) }).strict();
/** The caller's own latest answers, to show again without asking and paying twice. */
export const aiLatestQuery = z.object({ feature: z.enum(['business_note', 'books_check', 'improve_note', 'bank_lines']) });
export const aiLatest = z.object({ run: aiRun.nullable() });
