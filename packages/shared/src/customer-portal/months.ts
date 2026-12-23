import { z } from 'zod';

import { portalPeriod } from './index.js';
import { paginated } from '../pagination.js';

/**
 * The monthly paper list: what a customer must send every month, by when, and how far they are. The accounting firm
 * keeps one list for all its customers and can give one customer a list of their own, or none.
 */

/** The kinds that can be on a list. "Other documents" cannot: nobody could say when those are complete. */
export const MONTH_PAPER_KINDS = ['sales_bill', 'purchase_bill', 'expense', 'bank_statement'] as const;
export const monthPaperKind = z.enum(MONTH_PAPER_KINDS);
export type MonthPaperKind = z.infer<typeof monthPaperKind>;

export const MONTH_LIST_DEFAULT = { kinds: ['sales_bill', 'purchase_bill', 'bank_statement'] as MonthPaperKind[], dueDay: 5 };
export const MONTH_NOTE_MAX = 300;
/** How many months back a customer still sees and is asked about. */
export const MONTHS_SHOWN = 12;

/** The day a month's papers are due: `dueDay` of the month after it. */
export function monthDueOn(period: string, dueDay: number): string {
  return new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5, 7)), dueDay)).toISOString().slice(0, 10);
}

// ---------------------------------------------------------------- the list itself

const listFields = {
  kinds: z.array(monthPaperKind).min(1).max(MONTH_PAPER_KINDS.length).refine((k) => new Set(k).size === k.length),
  dueDay: z.number().int().min(1).max(28),
  /** The first month that is asked for. */
  startMonth: portalPeriod,
};

export const firmMonthList = z.object({ enabled: z.boolean(), ...listFields }).strict();
export type FirmMonthList = z.infer<typeof firmMonthList>;
export const firmMonthListView = firmMonthList.extend({
  canChange: z.boolean(),
  /** Customers with a list of their own, or with none. */
  different: z.number().int(),
});
export type FirmMonthListView = z.infer<typeof firmMonthListView>;

/** firm: the firm's list. own: this customer's own list. off: nothing is asked of this customer. */
export const companyMonthListBody = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('firm') }).strict(),
  z.object({ mode: z.literal('off') }).strict(),
  z.object({ mode: z.literal('own'), ...listFields }).strict(),
]);
export type CompanyMonthListBody = z.infer<typeof companyMonthListBody>;

// ---------------------------------------------------------------- how far each month is

/**
 * missing: nothing yet. sent: some papers are in, and nobody said that is all. all: complete. none: nothing this month.
 * again: the accountant says something is missing.
 */
export const MONTH_ITEM_STATES = ['missing', 'sent', 'all', 'none', 'again'] as const;
export const monthItemView = z.object({
  kind: monthPaperKind,
  state: z.enum(MONTH_ITEM_STATES),
  papers: z.number().int(),
  /** What the accountant says is missing. */
  note: z.string().nullable(),
  markedAt: z.string().nullable(),
  markedByName: z.string().nullable(),
});
export type MonthItemView = z.infer<typeof monthItemView>;
export const isMonthItemDone = (i: Pick<MonthItemView, 'state'>): boolean => i.state === 'all' || i.state === 'none';

/** open: not due yet. late: past its date. complete: every kind is in. */
export const MONTH_STATES = ['open', 'late', 'complete'] as const;
export const monthView = z.object({ period: z.string(), dueOn: z.string(), state: z.enum(MONTH_STATES), items: z.array(monthItemView) });
export type MonthView = z.infer<typeof monthView>;

export const portalMonthsView = z.object({
  accountant: z.string().nullable(),
  /** False when the accountant asks for no monthly list here. */
  on: z.boolean(),
  /** This customer's list as it is now, and where it comes from. Null when no firm looks after the company. */
  list: z.object({ mode: z.enum(['firm', 'own', 'off']), kinds: z.array(monthPaperKind), dueDay: z.number().int(), startMonth: z.string() }).nullable(),
  /** Newest first; the current month is included. */
  months: z.array(monthView),
  can: z.object({ mark: z.boolean(), askAgain: z.boolean(), changeList: z.boolean() }),
});
export type PortalMonthsView = z.infer<typeof portalMonthsView>;

export const markMonthBody = z.discriminatedUnion('state', [
  z.object({ state: z.literal('all'), period: portalPeriod, kind: monthPaperKind }).strict(),
  z.object({ state: z.literal('none'), period: portalPeriod, kind: monthPaperKind }).strict(),
  /** Takes back "all sent" or "nothing this month". */
  z.object({ state: z.literal('open'), period: portalPeriod, kind: monthPaperKind }).strict(),
  z.object({ state: z.literal('again'), period: portalPeriod, kind: monthPaperKind, note: z.string().trim().min(3).max(MONTH_NOTE_MAX) }).strict(),
]);
export type MarkMonthBody = z.infer<typeof markMonthBody>;

// ---------------------------------------------------------------- the accountant's view over all customers

/** `off`: nothing is asked of this customer for that month. */
export const PRACTICE_MONTH_STATES = [...MONTH_STATES, 'off'] as const;
export const practiceMonthListQuery = z.object({
  period: portalPeriod,
  state: z.enum(PRACTICE_MONTH_STATES).optional(),
  search: z.string().trim().min(1).max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type PracticeMonthListQuery = z.infer<typeof practiceMonthListQuery>;
export const practiceMonthView = z.object({
  company: z.object({ id: z.string().uuid(), name: z.string() }),
  state: z.enum(PRACTICE_MONTH_STATES),
  dueOn: z.string().nullable(),
  items: z.array(monthItemView.pick({ kind: true, state: true, papers: true })),
});
export type PracticeMonthView = z.infer<typeof practiceMonthView>;
export const practiceMonthListResponse = paginated(practiceMonthView).extend({
  totals: z.object({ open: z.number().int(), late: z.number().int(), complete: z.number().int(), off: z.number().int() }),
});
export type PracticeMonthListResponse = z.infer<typeof practiceMonthListResponse>;

export const remindMonthBody = z.object({ period: portalPeriod, companyIds: z.array(z.string().uuid()).min(1).max(200) }).strict();
export type RemindMonthBody = z.infer<typeof remindMonthBody>;
export const remindMonthResponse = z.object({ reminded: z.number().int() });
