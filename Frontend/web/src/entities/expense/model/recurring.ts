import type { ExpenseTemplate, RecurringScheduleInput } from '@books/shared';

import { newExpenseLine, trimDecimal, validateExpense } from './form.js';
import type { ExpenseDraft, ExpenseLineState, ExpensePartyOption, FormErrors } from './form.js';
import { encodeFieldIssue } from '../../../shared/i18n/index.js';
import { todayIso } from '../../../shared/lib/dates.js';

/** A saved template as the entry form's starting values (T-1513 D3). The party is fetched by id (the template stores the id only). */
export interface ExpenseTemplateSeed {
  paymentMode: 'paid' | 'payable';
  paidFromLedgerId: string;
  party: ExpensePartyOption | null;
  vendorName: string;
  vendorGstin: string;
  vendorStateCode: string;
  placeOfSupply: string;
  pricesIncludeTax: boolean;
  roundOffEnabled: boolean;
  reference: string;
  notes: string;
  /** Days after each generated expense's date that a payable one falls due; text, as typed. */
  dueInDays: string;
  costCentreId: string;
  lines: ExpenseLineState[];
}

/** How the host of a `template`-mode entry form reads the template and shows server problems on it. */
export interface ExpenseTemplateHandle {
  /** Validates the form (showing its errors) and returns the template, or `null` when something needs fixing. */
  build: () => ExpenseTemplate | null;
  showServerError: (error: unknown) => void;
}

export function expenseTemplateSeedFrom(template: ExpenseTemplate, party: ExpensePartyOption | null): ExpenseTemplateSeed {
  const lines: ExpenseLineState[] = template.lines.map((l) => ({
    ...newExpenseLine(),
    categoryId: l.categoryId,
    description: l.description ?? '',
    amount: trimDecimal(l.amount, 2),
    taxRateId: l.taxRateId ?? '',
    reverseCharge: l.reverseCharge ?? false,
    itc: l.itcEligibility ?? 'eligible',
  }));
  return {
    paymentMode: template.paymentMode,
    paidFromLedgerId: template.paidFromLedgerId ?? '',
    party,
    vendorName: template.vendorName ?? '',
    vendorGstin: template.vendorGstin ?? '',
    vendorStateCode: template.vendorStateCode ?? '',
    placeOfSupply: template.placeOfSupply ?? '',
    pricesIncludeTax: template.pricesIncludeTax ?? true,
    roundOffEnabled: template.roundOffEnabled ?? false,
    reference: template.reference ?? '',
    notes: template.notes ?? '',
    costCentreId: template.costCentreId ?? '',
    dueInDays: template.dueInDays === null || template.dueInDays === undefined ? '' : String(template.dueInDays),
    lines: lines.length > 0 ? lines : [newExpenseLine()],
  };
}

/**
 * Client checks and the template body of a recurring profile (T-1513 D3): the expense body without its per-run fields (date,
 * vendor bill number and date, due date, receipts), plus `dueInDays` for an expense on credit. The per-run fields are given
 * neutral values so the shared expense checks run unchanged, then dropped.
 */
export function validateExpenseTemplate(draft: Omit<ExpenseDraft, 'date' | 'dueDate' | 'vendorBillNumber' | 'vendorBillDate'> & { dueInDays: string }): {
  template: ExpenseTemplate | null;
  errors: FormErrors;
} {
  const { dueInDays, ...rest } = draft;
  const built = validateExpense({
    ...rest,
    date: todayIso(),
    dueDate: '',
    vendorBillNumber: '',
    vendorBillDate: '',
  });
  const errors: FormErrors = { ...built.errors };
  let days: number | null = null;
  if (draft.paymentMode === 'payable' && dueInDays.trim() !== '') {
    if (!/^\d{1,3}$/.test(dueInDays.trim()))
      errors['dueInDays'] = encodeFieldIssue({
        code: 'TOO_LARGE',
        params: { max: 365 },
      });
    else if (Number(dueInDays.trim()) > 365)
      errors['dueInDays'] = encodeFieldIssue({
        code: 'TOO_LARGE',
        params: { max: 365 },
      });
    else days = Number(dueInDays.trim());
  }
  if (!built.body || Object.keys(errors).length > 0) return { template: null, errors };
  const { date: _date, vendorBillNumber: _n, vendorBillDate: _d, dueDate: _due, receiptIds: _r, ...body } = built.body;
  void [_date, _n, _d, _due, _r];
  return {
    template: {
      ...body,
      ...(draft.paymentMode === 'payable' && days !== null ? { dueInDays: days } : {}),
    },
    errors,
  };
}

type DynamicT = (key: string, options?: object) => string;

/** The one-line schedule, e.g. "Every month on day 5" (T-1513 D2), worded per unit with a plural on the repeat count. `t` is the expenses translator. */
export function expenseScheduleSummary(t: unknown, schedule: RecurringScheduleInput): string {
  const withDay = schedule.unit !== 'week' && schedule.dayOfMonth !== null && schedule.dayOfMonth !== undefined;
  return (t as DynamicT)(`expenses:recurring.summary.${schedule.unit}${withDay ? 'Day' : ''}`, { count: schedule.every, day: schedule.dayOfMonth ?? '' });
}
