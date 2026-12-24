import { AI_QUESTION_FIELDS, MONTH_PAPER_KINDS, type AiClientAnswer, type AiClientFilter, type PracticeClientSummaryRow } from '@books/shared';
import type { PoolClient } from 'pg';
import { z } from 'zod';

import type { TenancyContext } from '../../../common/context.js';
import { daysBetween } from '../../../common/module-kit.js';
import { clientSummary } from '../../ca-workspace/ca-workspace.service.js';
import * as portalPractice from '../../customer-portal/customer-portal.practice.service.js';
import { todayIst } from '../ai.match.js';
import { question, type WideFeature } from '../ai.types.js';

/** The accountant's question becomes a filter; the filter runs here, over the customers the asker may see. Only the question leaves. */
type Field = (typeof AI_QUESTION_FIELDS)[number];
const ALL = 100_000;
const SHOWN = 200;

const MEANS: Record<Field, string> = {
  health: 'attention, watch or ok: how much help the customer needs now',
  gst_late: 'number of GST returns past their due date',
  gst_not_filed: 'number of GST returns of the last period not filed yet',
  review_waiting: 'entries waiting for review',
  review_late: 'entries waiting for review for too long',
  requests_open: 'questions or papers asked of the customer and not answered',
  requests_overdue: 'the same, past the date',
  tasks_open: 'open tasks of the firm for this customer',
  tasks_overdue: 'the same, past the date',
  statement_problems: 'bank statement files that could not be read or need help',
  accounts_without_statement: 'bank accounts with no statement at all',
  days_since_statement: 'days since the last day covered by bank statements',
  days_since_activity: 'days since anything happened in the books',
  year_open: '1 when the last financial year is not closed yet, else 0',
  staff: 'how many people of the firm look after this customer',
};

const answer = z.object({
  understood: z.boolean().describe('False when the question cannot be answered with these fields.'),
  papersMonth: z.string().describe('YYYY-MM when the question is about papers customers sent for a month, else empty.'),
  papersKind: z.enum(['any', ...MONTH_PAPER_KINDS]),
  papersSent: z.boolean().describe('True for customers who sent them, false for those who did not.'),
  match: z.enum(['all', 'any']),
  conditions: z.array(z.object({ field: z.enum(AI_QUESTION_FIELDS), is: z.enum(['at_least', 'at_most', 'equals']), value: z.string() })),
  name: z.string().describe('Part of a customer name the question is limited to, or empty.'),
  sortBy: z.enum([...AI_QUESTION_FIELDS, 'name']),
  most: z.boolean().describe('True to put the largest first.'),
  limit: z.number().int().describe('How many were asked for, or 0 for all.'),
});

const validValue = (field: Field, value: string): boolean => (field === 'health' ? ['attention', 'watch', 'ok'].includes(value) : /^\d{1,6}$/.test(value));

export const clientQuestion: WideFeature = {
  over: 'firm',
  prepare: async (_ctx, { question: asked }: { question: string }) =>
    question({
      tier: 'small',
      system: `An accounting firm in India asks a question about its customers. Turn it into a filter over the list of customers. You do not see the customers and do not answer the question yourself.
Fields:\n${AI_QUESTION_FIELDS.map((f) => `- ${f}: ${MEANS[f]}`).join('\n')}
Papers sent for a month (sales bills, purchase bills, expense receipts, bank statements) are asked with papersMonth, papersKind and papersSent; "bills" without more means any.
Today is ${todayIst()}. A month without a year is the latest one that is not in the future. Questions about money, profit, tax amounts or anything not listed are not understood.`,
      parts: [{ text: asked }],
      schema: answer,
      maxTokens: 3000,
      finish: async (_after, a): Promise<AiClientFilter> => {
        const papers = /^\d{4}-(0[1-9]|1[0-2])$/.test(a.papersMonth) ? { period: a.papersMonth, kind: a.papersKind === 'any' ? null : a.papersKind, sent: a.papersSent } : null;
        const conditions = a.conditions.filter((c) => validValue(c.field, c.value.trim())).map((c) => ({ ...c, value: c.value.trim() }));
        const name = a.name.trim().slice(0, 100);
        // A condition that makes no sense must not quietly turn into "every customer".
        const usable = conditions.length === a.conditions.length && (papers !== null || conditions.length > 0 || name !== '' || a.sortBy !== 'name');
        return { understood: a.understood && usable, papers, match: a.match, conditions, name, sortBy: a.sortBy, most: a.most, limit: a.limit > 0 ? Math.min(a.limit, SHOWN) : null };
      },
    }),
};

// ------------------------------------------------------------------ the answer

/** Null: this customer has no such figure, or the asker may not see it. */
function figure(r: PracticeClientSummaryRow, field: Field, today: string): number | string | null {
  const returns = r.gst ? [r.gst.gstr1, r.gst.gstr3b] : null;
  switch (field) {
    case 'health':
      return r.health;
    case 'gst_late':
      return returns && returns.filter((g) => g.overdue).length;
    case 'gst_not_filed':
      return returns && returns.filter((g) => g.status !== 'filed').length;
    case 'review_waiting':
      return r.review.waiting;
    case 'review_late':
      return r.review.late;
    case 'requests_open':
      return r.requests?.open ?? null;
    case 'requests_overdue':
      return r.requests?.overdue ?? null;
    case 'tasks_open':
      return r.tasks?.open ?? null;
    case 'tasks_overdue':
      return r.tasks?.overdue ?? null;
    case 'statement_problems':
      return r.statements?.attention ?? null;
    case 'accounts_without_statement':
      return r.statements?.accountsWithout ?? null;
    case 'days_since_statement':
      return r.statements?.coveredTo ? Math.max(0, daysBetween(r.statements.coveredTo, today)) : null;
    case 'days_since_activity':
      return r.lastActivityAt ? Math.max(0, daysBetween(r.lastActivityAt.slice(0, 10), today)) : null;
    case 'year_open':
      return r.yearEnd.status === 'open' && r.yearEnd.ended ? 1 : 0;
    case 'staff':
      return r.staff.length;
  }
}

const URGENCY = ['ok', 'watch', 'attention'];
const weight = (v: number | string | null): number => (v === null ? -1 : typeof v === 'number' ? v : URGENCY.indexOf(v));

function holds(value: number | string | null, c: AiClientFilter['conditions'][number]): boolean {
  if (value === null) return false;
  const [have, want] = [weight(value), c.field === 'health' ? URGENCY.indexOf(c.value) : Number(c.value)];
  if (c.is === 'equals') return have === want;
  return c.is === 'at_least' ? have >= want : have <= want;
}

export async function answerClients(input: { client: PoolClient; userId: string; tenancy: TenancyContext; ip: string; requestId: string }, f: AiClientFilter): Promise<AiClientAnswer> {
  if (!f.understood) return { filter: f, total: 0, rows: [] };
  const today = todayIst();
  const { data } = await clientSummary(input, { sort: 'urgency', page: 1, pageSize: ALL, ...(f.name ? { search: f.name } : {}) });

  let papers: Map<string, number> | null = null;
  if (f.papers) {
    const { period, kind } = f.papers;
    const sent = await portalPractice.customers(await portalPractice.buildCtx(input), { period, sort: 'name', page: 1, pageSize: ALL });
    papers = new Map(sent.data.map((c) => [c.id, kind ? c.sent[kind] : MONTH_PAPER_KINDS.reduce((n, k) => n + c.sent[k], 0)]));
  }

  const fields = [...new Set([...f.conditions.map((c) => c.field), ...(f.sortBy === 'name' ? [] : [f.sortBy])])];
  const rows = data
    .filter((r) => !f.papers || (papers!.has(r.company.id) && papers!.get(r.company.id)! > 0 === f.papers.sent))
    .filter((r) => {
      if (f.conditions.length === 0) return true;
      const test = (c: AiClientFilter['conditions'][number]) => holds(figure(r, c.field, today), c);
      return f.match === 'any' ? f.conditions.some(test) : f.conditions.every(test);
    });
  const { sortBy } = f;
  rows.sort((a, b) => {
    const byName = a.company.name.localeCompare(b.company.name);
    if (sortBy === 'name') return byName;
    const diff = weight(figure(a, sortBy, today)) - weight(figure(b, sortBy, today));
    return (f.most ? -diff : diff) || byName;
  });
  return {
    filter: f,
    total: rows.length,
    rows: rows.slice(0, f.limit ?? SHOWN).map((r) => ({
      company: r.company,
      health: r.health,
      values: [
        ...(f.papers ? [{ field: 'papers' as const, value: String(papers!.get(r.company.id) ?? 0) }] : []),
        ...fields.map((field) => ({ field, value: String(figure(r, field, today) ?? '') })),
      ],
    })),
  };
}
