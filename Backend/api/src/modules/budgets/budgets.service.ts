import {
  BUDGET_MONTHS,
  type BudgetBody,
  type BudgetDetailView,
  type BudgetFigures,
  type BudgetLedger,
  type BudgetListResponse,
  type BudgetReportQuery,
  type BudgetReportView,
  type BudgetSummaryView,
  type CostCentreReportQuery,
  type CostCentreReportView,
  type ListBudgetsQuery,
  type UpdateBudgetBody,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import * as repo from './budgets.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import * as accountingReports from '../accounting/accounting.reports.service.js';
import type { AccountingCtx } from '../accounting/accounting.types.js';
import { recordOn } from '../audit/audit.service.js';
import * as mastersService from '../masters/masters.service.js';

/**
 * M21 — budgets and cost-centre figures. A budget is a plan: nothing here writes to the books. Actuals always come from
 * the accounting module's posted lines. Every function runs in the caller's transaction.
 */

const ZERO = new Decimal(0);
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// ----------------------------------------------------------------- helpers

/** First day of each of the year's twelve months. */
export function monthsOf(yearStart: string): string[] {
  const [y, m] = yearStart.split('-').map((p) => Number.parseInt(p, 10)) as [number, number];
  return Array.from({ length: BUDGET_MONTHS }, (_, i) => {
    const index = m - 1 + i;
    return `${y + Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}-01`;
  });
}

function lastDayOf(monthStart: string): string {
  const [y, m] = monthStart.split('-').map((p) => Number.parseInt(p, 10)) as [number, number];
  return `${monthStart.slice(0, 8)}${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
}

/** Income grows with credits, spending with debits. */
function actualOf(nature: BudgetLedger['nature'], debit: Decimal.Value, credit: Decimal.Value): Decimal {
  return nature === 'income' ? new Decimal(credit).minus(debit) : new Decimal(debit).minus(credit);
}

export function figures(nature: BudgetLedger['nature'], budget: Decimal, actual: Decimal): BudgetFigures {
  const variance = nature === 'income' ? actual.minus(budget) : budget.minus(actual);
  return {
    budget: budget.toFixed(2),
    actual: actual.toFixed(2),
    variance: variance.toFixed(2),
    usedPercent: budget.isZero() ? null : actual.div(budget).times(100).toFixed(1),
  };
}

const sum = (values: Iterable<Decimal>): Decimal => {
  let total = ZERO;
  for (const v of values) total = total.plus(v);
  return total;
};

type LedgerMap = Map<string, BudgetLedger & { active: boolean }>;

/** Every income and expense ledger, active or not (a deactivated one still has history). */
async function pnlLedgers(ctx: AccountingCtx): Promise<LedgerMap> {
  const out: LedgerMap = new Map();
  for (const l of await mastersService.listReportLedgers(ctx.client, ctx.companyId)) {
    if (l.nature === 'income' || l.nature === 'expense') {
      out.set(l.id, { id: l.id, name: l.name, groupName: l.groupName, nature: l.nature, active: l.status === 'active' });
    }
  }
  return out;
}

const ledgerRef = ({ id, name, groupName, nature }: BudgetLedger): BudgetLedger => ({ id, name, groupName, nature });

const byNatureThenName = (a: BudgetLedger, b: BudgetLedger): number =>
  a.nature === b.nature ? a.groupName.localeCompare(b.groupName) || a.name.localeCompare(b.name) : a.nature === 'income' ? -1 : 1;

/** Budget id to ledger id to month to amount. */
async function amountsOf(ctx: AccountingCtx, ids: string[]): Promise<Map<string, Map<string, Map<string, Decimal>>>> {
  const out = new Map<string, Map<string, Map<string, Decimal>>>();
  for (const r of await repo.listAmounts(ctx.client, ctx.companyId, ids)) {
    const ledgers = out.get(r.budgetId) ?? new Map<string, Map<string, Decimal>>();
    out.set(r.budgetId, ledgers);
    const months = ledgers.get(r.ledgerId) ?? new Map<string, Decimal>();
    ledgers.set(r.ledgerId, months);
    months.set(r.month, new Decimal(r.amount));
  }
  return out;
}

async function summaries(ctx: AccountingCtx, rows: repo.BudgetRow[], ledgers: LedgerMap, startMonth: number): Promise<BudgetSummaryView[]> {
  const amounts = await amountsOf(ctx, rows.map((r) => r.id));
  const centreIds = [...new Set(rows.flatMap((r) => (r.costCentreId ? [r.costCentreId] : [])))];
  const centres = new Map((await mastersService.getCostCentresByIds(ctx.client, ctx.companyId, centreIds)).map((c) => [c.id, c.name]));
  return rows.map((r) => {
    const total = (nature: BudgetLedger['nature']): string =>
      sum([...(amounts.get(r.id) ?? [])].flatMap(([id, months]) => (ledgers.get(id)?.nature === nature ? [...months.values()] : []))).toFixed(2);
    return {
      id: r.id,
      name: r.name,
      yearStart: r.yearStart,
      yearLabel: accountingReports.financialYearOf(r.yearStart, startMonth).label,
      costCentre: r.costCentreId ? { id: r.costCentreId, name: centres.get(r.costCentreId) ?? '' } : null,
      income: total('income'),
      expense: total('expense'),
      version: r.version,
      updatedAt: r.updatedAt,
    };
  });
}

// ------------------------------------------------------------------- reads

export async function listBudgets(ctx: AccountingCtx, query: ListBudgetsQuery): Promise<BudgetListResponse> {
  const books = await accountingReports.loadBooks(ctx);
  const ledgers = await pnlLedgers(ctx);
  const rows = await repo.listBudgets(ctx.client, ctx.companyId, query.yearStart ?? null);
  // Every year of the books and the next one, newest first.
  const years: BudgetListResponse['years'] = [];
  const current = accountingReports.financialYearOf(books.today, books.startMonth);
  let year = Number.parseInt(current.startDate.slice(0, 4), 10) + 1;
  for (; ; year -= 1) {
    const fy = accountingReports.financialYearOf(`${year}${current.startDate.slice(4)}`, books.startMonth);
    if (fy.startDate < books.firstFyStart) break;
    years.push({ yearStart: fy.startDate, label: fy.label });
  }
  return {
    budgets: await summaries(ctx, rows, ledgers, books.startMonth),
    ledgers: [...ledgers.values()].filter((l) => l.active).map(ledgerRef).sort(byNatureThenName),
    years,
  };
}

async function load(ctx: AccountingCtx, id: string, lock = false): Promise<repo.BudgetRow> {
  const row = await repo.findBudget(ctx.client, ctx.companyId, id, lock);
  if (!row) throw new AppError('BUDGET_NOT_FOUND');
  return row;
}

export async function getBudget(ctx: AccountingCtx, id: string): Promise<BudgetDetailView> {
  const row = await load(ctx, id);
  const ledgers = await pnlLedgers(ctx);
  const { startMonth } = await accountingReports.loadBooks(ctx);
  const [summary] = await summaries(ctx, [row], ledgers, startMonth);
  const amounts = (await amountsOf(ctx, [id])).get(id) ?? new Map<string, Map<string, Decimal>>();
  const months = monthsOf(row.yearStart);
  return {
    ...summary!,
    months,
    lines: [...amounts]
      .flatMap(([ledgerId, values]) => {
        const ledger = ledgers.get(ledgerId);
        return ledger ? [{ ledger: ledgerRef(ledger), amounts: months.map((m) => (values.get(m) ?? ZERO).toFixed(2)), total: sum(values.values()).toFixed(2) }] : [];
      })
      .sort((a, b) => byNatureThenName(a.ledger, b.ledger)),
  };
}

/** Budget against actual, ledger by ledger and month by month, for whole months of the budget's year. */
export async function report(ctx: AccountingCtx, id: string, query: BudgetReportQuery): Promise<BudgetReportView> {
  const row = await load(ctx, id);
  const year = monthsOf(row.yearStart);
  const from = query.from ?? year[0]!;
  const to = query.to ?? year[BUDGET_MONTHS - 1]!;
  if (!year.includes(from) || !year.includes(to) || from > to) throw new AppError('BUDGET_RANGE_INVALID');
  const months = year.filter((m) => m >= from && m <= to);

  const ledgers = await pnlLedgers(ctx);
  const { startMonth } = await accountingReports.loadBooks(ctx);
  const [summary] = await summaries(ctx, [row], ledgers, startMonth);
  const budgeted = (await amountsOf(ctx, [id])).get(id) ?? new Map<string, Map<string, Decimal>>();
  const actual = new Map<string, Map<string, Decimal>>();
  const moves = await accountingReports.monthlyLedgerMovement(ctx, { dateFrom: from, dateTo: lastDayOf(to), costCentreId: row.costCentreId });
  for (const m of moves) {
    const ledger = ledgers.get(m.ledgerId);
    if (!ledger) continue;
    const values = actual.get(m.ledgerId) ?? new Map<string, Decimal>();
    actual.set(m.ledgerId, values);
    values.set(m.month, actualOf(ledger.nature, m.debit, m.credit));
  }

  const over = (source: Map<string, Map<string, Decimal>>, ledgerId: string, within: string[]): Decimal =>
    sum(within.map((m) => source.get(ledgerId)?.get(m) ?? ZERO));
  const ids = [...new Set([...budgeted.keys(), ...actual.keys()])].filter((ledgerId) => ledgers.has(ledgerId));
  const totalOf = (nature: BudgetLedger['nature'], source: Map<string, Map<string, Decimal>>, within: string[]): Decimal =>
    sum(ids.filter((ledgerId) => ledgers.get(ledgerId)!.nature === nature).map((ledgerId) => over(source, ledgerId, within)));

  return {
    budget: summary!,
    from,
    to,
    rows: ids
      .map((ledgerId) => {
        const ledger = ledgers.get(ledgerId)!;
        return { ledger: ledgerRef(ledger), budgeted: budgeted.has(ledgerId), ...figures(ledger.nature, over(budgeted, ledgerId, months), over(actual, ledgerId, months)) };
      })
      .filter((r) => r.budgeted || r.actual !== '0.00')
      .sort((a, b) => byNatureThenName(a.ledger, b.ledger)),
    income: figures('income', totalOf('income', budgeted, months), totalOf('income', actual, months)),
    expense: figures('expense', totalOf('expense', budgeted, months), totalOf('expense', actual, months)),
    months: months.map((month) => ({
      month,
      incomeBudget: totalOf('income', budgeted, [month]).toFixed(2),
      incomeActual: totalOf('income', actual, [month]).toFixed(2),
      expenseBudget: totalOf('expense', budgeted, [month]).toFixed(2),
      expenseActual: totalOf('expense', actual, [month]).toFixed(2),
    })),
  };
}

/** Income, spending and what is left per cost centre; the last row is everything posted without one. */
export async function costCentreReport(ctx: AccountingCtx, query: CostCentreReportQuery): Promise<CostCentreReportView> {
  const ledgers = await pnlLedgers(ctx);
  const totals = new Map<string | null, { income: Decimal; expense: Decimal }>();
  for (const m of await accountingReports.costCentreMovement(ctx, query)) {
    const nature = ledgers.get(m.ledgerId)?.nature;
    if (!nature) continue;
    const t = totals.get(m.costCentreId) ?? { income: ZERO, expense: ZERO };
    totals.set(m.costCentreId, { ...t, [nature]: t[nature].plus(actualOf(nature, m.debit, m.credit)) });
  }
  const names = new Map(
    (await mastersService.getCostCentresByIds(ctx.client, ctx.companyId, [...totals.keys()].filter((k): k is string => k !== null))).map((c) => [c.id, c.name]),
  );
  const view = (t: { income: Decimal; expense: Decimal }) => ({ income: t.income.toFixed(2), expense: t.expense.toFixed(2), net: t.income.minus(t.expense).toFixed(2) });
  return {
    ...query,
    rows: [...totals]
      .map(([id, t]) => ({ costCentre: id === null ? null : { id, name: names.get(id) ?? '' }, ...view(t) }))
      .sort((a, b) => (a.costCentre === null ? 1 : b.costCentre === null ? -1 : a.costCentre.name.localeCompare(b.costCentre.name))),
    total: view({ income: sum([...totals.values()].map((t) => t.income)), expense: sum([...totals.values()].map((t) => t.expense)) }),
  };
}

// ------------------------------------------------------------------ writes

/** `kept`: ledgers and cost centre the budget already uses may stay although they were deactivated since. */
async function check(ctx: AccountingCtx, body: BudgetBody, kept: { ledgerIds: Set<string>; costCentreId: string | null }): Promise<void> {
  const { startMonth } = await accountingReports.loadBooks(ctx);
  if (Number.parseInt(body.yearStart.slice(5, 7), 10) !== startMonth) throw new AppError('BUDGET_YEAR_INVALID', { month: MONTH_NAMES[startMonth - 1]! });
  const ledgers = await pnlLedgers(ctx);
  const seen = new Set<string>();
  for (const { ledgerId } of body.lines) {
    const ledger = ledgers.get(ledgerId);
    if (!ledger || seen.has(ledgerId) || (!ledger.active && !kept.ledgerIds.has(ledgerId))) throw new AppError('BUDGET_LEDGER_INVALID');
    seen.add(ledgerId);
  }
  if (body.costCentreId && body.costCentreId !== kept.costCentreId) {
    const [centre] = await mastersService.getCostCentresByIds(ctx.client, ctx.companyId, [body.costCentreId]);
    if (centre?.status !== 'active') throw new AppError('ACCOUNTING_COST_CENTRE_INVALID');
  }
}

const amountRows = (body: BudgetBody) => {
  const months = monthsOf(body.yearStart);
  return body.lines.flatMap((l) => l.amounts.map((amount, i) => ({ ledgerId: l.ledgerId, month: months[i]!, amount })));
};

async function uniqueName<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if ((err as { constraint?: string }).constraint === 'budgets_year_name_key') {
      throw new AppError('BUDGET_NAME_TAKEN', undefined, { fieldIssues: { name: [{ code: 'ALREADY_EXISTS' }] }, cause: err });
    }
    throw err;
  }
}

async function audit(ctx: AccountingCtx, action: string, id: string, b: { name: string; yearStart: string; costCentreId: string | null }, ledgerCount?: number): Promise<void> {
  await recordOn(
    ctx.client,
    {
      action,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'budget',
      entityId: id,
      summary: { name: b.name, yearStart: b.yearStart, costCentreId: b.costCentreId, ...(ledgerCount === undefined ? {} : { ledgerCount }) },
    },
    { userId: ctx.actor.userId, ip: ctx.actor.ip, requestId: ctx.actor.requestId },
  );
}

export async function createBudget(ctx: AccountingCtx, body: BudgetBody): Promise<BudgetDetailView> {
  await check(ctx, body, { ledgerIds: new Set(), costCentreId: null });
  const id = await uniqueName(() => repo.insertBudget(ctx.client, ctx.companyId, ctx.actor.userId, body));
  await repo.replaceAmounts(ctx.client, ctx.companyId, id, amountRows(body));
  await audit(ctx, AUDIT_ACTIONS.BUDGET_CREATED, id, body, body.lines.length);
  return getBudget(ctx, id);
}

export async function updateBudget(ctx: AccountingCtx, id: string, { expectedVersion, ...body }: UpdateBudgetBody): Promise<BudgetDetailView> {
  const current = await load(ctx, id, true);
  if (current.version !== expectedVersion) throw new AppError('BUDGET_VERSION_CONFLICT', { current: current.version });
  const kept = new Set((await repo.listAmounts(ctx.client, ctx.companyId, [id])).map((r) => r.ledgerId));
  await check(ctx, body, { ledgerIds: kept, costCentreId: current.costCentreId });
  await uniqueName(() => repo.updateBudget(ctx.client, ctx.companyId, id, ctx.actor.userId, body));
  await repo.replaceAmounts(ctx.client, ctx.companyId, id, amountRows(body));
  await audit(ctx, AUDIT_ACTIONS.BUDGET_UPDATED, id, body, body.lines.length);
  return getBudget(ctx, id);
}

export async function deleteBudget(ctx: AccountingCtx, id: string): Promise<void> {
  const row = await load(ctx, id, true);
  await repo.deleteBudget(ctx.client, ctx.companyId, id);
  await audit(ctx, AUDIT_ACTIONS.BUDGET_DELETED, id, row);
}
