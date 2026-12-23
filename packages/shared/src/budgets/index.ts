import { z } from 'zod';

import { unsignedMoneyString } from '../masters/common.js';

/**
 * M21 — budgets: twelve monthly amounts per income or expense ledger for one financial year, for the whole company or
 * one cost centre, compared with what was actually posted. Money is a decimal STRING.
 */
export const BUDGET_MONTHS = 12;
export const BUDGET_MAX_LEDGERS = 300;

const monthStart = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-01$/);

export const budgetLineInput = z
  .object({
    ledgerId: z.string().uuid(),
    /** One amount per month, first month of the financial year first. */
    amounts: z.array(unsignedMoneyString).length(BUDGET_MONTHS),
  })
  .strict();

export const budgetBody = z
  .object({
    name: z.string().trim().min(1).max(80),
    /** First day of the financial year. */
    yearStart: monthStart,
    /** Null = the whole company. */
    costCentreId: z.string().uuid().nullable(),
    lines: z.array(budgetLineInput).min(1).max(BUDGET_MAX_LEDGERS),
  })
  .strict();
export type BudgetBody = z.infer<typeof budgetBody>;

export const updateBudgetBody = budgetBody.extend({ expectedVersion: z.number().int().min(1) }).strict();
export type UpdateBudgetBody = z.infer<typeof updateBudgetBody>;

export const budgetIdParams = z.object({ id: z.string().uuid() });
export const listBudgetsQuery = z.object({ yearStart: monthStart.optional() });
export type ListBudgetsQuery = z.infer<typeof listBudgetsQuery>;

const nameRef = z.object({ id: z.string().uuid(), name: z.string() });

export const budgetSummaryView = z.object({
  id: z.string().uuid(),
  name: z.string(),
  yearStart: z.string(),
  yearLabel: z.string(),
  costCentre: nameRef.nullable(),
  income: z.string(),
  expense: z.string(),
  version: z.number().int(),
  updatedAt: z.string(),
});
export type BudgetSummaryView = z.infer<typeof budgetSummaryView>;

export const budgetLedger = nameRef.extend({ groupName: z.string(), nature: z.enum(['income', 'expense']) });
export type BudgetLedger = z.infer<typeof budgetLedger>;

export const budgetDetailView = budgetSummaryView.extend({
  /** First day of each month, in order. */
  months: z.array(z.string()).length(BUDGET_MONTHS),
  lines: z.array(z.object({ ledger: budgetLedger, amounts: z.array(z.string()).length(BUDGET_MONTHS), total: z.string() })),
});
export type BudgetDetailView = z.infer<typeof budgetDetailView>;

export const budgetListResponse = z.object({
  budgets: z.array(budgetSummaryView),
  /** Income and expense ledgers a budget line can use. */
  ledgers: z.array(budgetLedger),
  /** Financial years a budget can be made for: every year of the books and the next one, newest first. */
  years: z.array(z.object({ yearStart: z.string(), label: z.string() })),
});
export type BudgetListResponse = z.infer<typeof budgetListResponse>;

/** Whole months; both default to the full year. */
export const budgetReportQuery = z.object({ from: monthStart.optional(), to: monthStart.optional() });
export type BudgetReportQuery = z.infer<typeof budgetReportQuery>;

const figures = {
  budget: z.string(),
  /** Income: credit less debit. Expense: debit less credit. */
  actual: z.string(),
  /** Signed, positive is good: income above budget, or spending below it. */
  variance: z.string(),
  /** Actual as a percentage of budget, one decimal; null when nothing was budgeted. */
  usedPercent: z.string().nullable(),
};
export const budgetFigures = z.object(figures);
export type BudgetFigures = z.infer<typeof budgetFigures>;

export const budgetReportView = z.object({
  budget: budgetSummaryView,
  from: z.string(),
  to: z.string(),
  /** Every budgeted ledger, and every other ledger of the same kind with activity (`budgeted: false`). */
  rows: z.array(z.object({ ledger: budgetLedger, budgeted: z.boolean(), ...figures })),
  income: budgetFigures,
  expense: budgetFigures,
  months: z.array(z.object({ month: z.string(), incomeBudget: z.string(), incomeActual: z.string(), expenseBudget: z.string(), expenseActual: z.string() })),
});
export type BudgetReportView = z.infer<typeof budgetReportView>;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const costCentreReportQuery = z.object({ dateFrom: isoDate, dateTo: isoDate });
export type CostCentreReportQuery = z.infer<typeof costCentreReportQuery>;

const centreFigures = { income: z.string(), expense: z.string(), net: z.string() };
export const costCentreReportView = z.object({
  dateFrom: z.string(),
  dateTo: z.string(),
  /** `costCentre: null` is everything posted without a cost centre. */
  rows: z.array(z.object({ costCentre: nameRef.nullable(), ...centreFigures })),
  total: z.object(centreFigures),
});
export type CostCentreReportView = z.infer<typeof costCentreReportView>;
