import { BUDGET_MONTHS } from '@books/shared';
import type { BudgetBody, BudgetDetailView, BudgetLedger } from '@books/shared';

import { ApiError } from '../../../shared/api/client.js';
import { cellAmount, completeTypedAmount, isPositiveMoney, normalizeDecimalInput, sumMoney } from '../../../shared/lib/money.js';

/** One budget row: amounts are the text typed (decimal strings, never numbers). */
export interface BudgetFormLine {
  ledger: BudgetLedger;
  amounts: string[];
}

export interface BudgetFormState {
  name: string;
  yearStart: string;
  /** Empty = the whole company. */
  costCentreId: string;
  lines: BudgetFormLine[];
}

export type BudgetFormError = 'nameRequired' | 'nameTaken' | 'noLines' | 'amountInvalid';

/** First day of each month of the year that starts at `yearStart`. */
export function monthsOfYear(yearStart: string): string[] {
  const [year = 0, month = 1] = yearStart.split('-').map((part) => Number.parseInt(part, 10));
  return Array.from({ length: BUDGET_MONTHS }, (_, i) => {
    const index = month - 1 + i;
    return `${year + Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}-01`;
  });
}

export const emptyLine = (ledger: BudgetLedger): BudgetFormLine => ({ ledger, amounts: Array.from({ length: BUDGET_MONTHS }, () => '') });

export function budgetToForm(budget: BudgetDetailView): BudgetFormState {
  return {
    name: budget.name,
    yearStart: budget.yearStart,
    costCentreId: budget.costCentre?.id ?? '',
    lines: budget.lines.map((line) => ({ ledger: line.ledger, amounts: line.amounts.map((a) => (isPositiveMoney(a) ? a : '')) })),
  };
}

export const lineTotal = (line: BudgetFormLine): string => sumMoney(line.amounts.map(cellAmount));

export function natureTotal(lines: readonly BudgetFormLine[], nature: BudgetLedger['nature']): string {
  return sumMoney(lines.filter((l) => l.ledger.nature === nature).map(lineTotal));
}

/** Blank means nothing planned that month. */
export function isValidAmount(raw: string): boolean {
  if (raw.trim() === '') return true;
  const value = normalizeDecimalInput(completeTypedAmount(raw), 2);
  return value !== null && !value.startsWith('-');
}

/** Copies the first month to the other eleven. */
export const fillYear = (line: BudgetFormLine): BudgetFormLine => ({ ...line, amounts: line.amounts.map(() => line.amounts[0] ?? '') });

export function validateBudget(state: BudgetFormState): BudgetFormError[] {
  const errors: BudgetFormError[] = [];
  if (state.name.trim() === '') errors.push('nameRequired');
  if (state.lines.length === 0) errors.push('noLines');
  if (state.lines.some((l) => !l.amounts.every(isValidAmount))) errors.push('amountInvalid');
  return errors;
}

export function budgetPayload(state: BudgetFormState): BudgetBody {
  return {
    name: state.name.trim(),
    yearStart: state.yearStart,
    costCentreId: state.costCentreId || null,
    lines: state.lines.map((l) => ({ ledgerId: l.ledger.id, amounts: l.amounts.map(cellAmount) })),
  };
}

export const isNameTaken = (error: unknown): boolean => error instanceof ApiError && error.reason === 'BUDGET_NAME_TAKEN';
