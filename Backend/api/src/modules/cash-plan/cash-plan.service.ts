import {
  CASH_PLAN_DAYS,
  EXPENSE_RECURRING_FEATURE,
  type CashEntryView,
  type CashItemBody,
  type CashItemList,
  type CashItemUpdateBody,
  type CashItemView,
  type CashPlanSettingsBody,
  type CashPlanSettingsView,
  type CashPlanView,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import { dailyBalances, itemDates, lowPoints, weekly } from './cash-plan.compute.js';
import * as repo from './cash-plan.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { assertRecordVersion, auditModule, found, insertRow, lockOn, money, updateRow, type ModuleCtx } from '../../common/module-kit.js';
import * as accountingReports from '../accounting/accounting.reports.service.js';
import { addDays } from '../accounting/accounting.rules.js';
import * as recurringExpenses from '../expenses/expenses.recurring.service.js';
import * as loans from '../loans/loans.service.js';
import { todayIst } from '../notifications/notifications.dates.js';
import * as outstanding from '../reports/reports.outstanding.service.js';
import * as settingsService from '../settings/settings.service.js';

/**
 * Cash in the next 90 days. Money in the bank and in cash today, plus what customers owe on the day it is due (and the
 * days they usually take), less bills, loan instalments, recurring expenses and the regular items typed in here. Every
 * figure comes from the module that owns it; nothing is posted and nothing is guessed.
 */
const NO_SETTINGS: CashPlanSettingsView = { minBalance: '0.00', customerDelayDays: 0, warn: false, version: 0 };
const sum = (rows: Array<{ amount: string }>): string => money(rows.reduce((s, r) => s.plus(r.amount), new Decimal(0)));

async function settingsOf(ctx: ModuleCtx): Promise<CashPlanSettingsView> {
  const row = await repo.findSettings(ctx);
  return row ? { minBalance: row.minBalance, customerDelayDays: row.customerDelayDays, warn: row.warn, version: row.version } : NO_SETTINGS;
}

export async function plan(ctx: ModuleCtx): Promise<CashPlanView> {
  const today = todayIst();
  const until = addDays(today, CASH_PLAN_DAYS - 1);
  const settings = await settingsOf(ctx);
  const entries: CashEntryView[] = [];
  /** Money out whose day has passed still has to be paid: it counts today. */
  const out = (e: Omit<CashEntryView, 'direction' | 'late'>): void => {
    if (e.date <= until) entries.push({ ...e, direction: 'out', late: e.date < today, date: e.date < today ? today : e.date });
  };

  const owed = (await outstanding.openItemsAsOf(ctx, { side: 'receivable', asOf: today })).filter((i) => new Decimal(i.balance).gt(0));
  const lateFromCustomers: Array<{ amount: string }> = [];
  for (const i of owed) {
    const date = addDays(i.dueDate ?? i.date, settings.customerDelayDays);
    // Nobody knows when a late customer will pay, so that money is shown but never relied on.
    if (date < today) lateFromCustomers.push({ amount: i.balance });
    else if (date <= until) entries.push({ date, kind: 'customer', direction: 'in', name: i.partyName, number: i.number, refId: i.targetId, amount: i.balance, late: false });
  }
  for (const i of await outstanding.openItemsAsOf(ctx, { side: 'payable', asOf: today })) {
    if (new Decimal(i.balance).gt(0)) out({ date: i.dueDate ?? i.date, kind: i.targetType === 'expense' ? 'expense' : 'bill', name: i.partyName, number: i.number, refId: i.targetId, amount: i.balance });
  }
  if (await settingsService.isFeatureEnabled(ctx.client, ctx.companyId, 'loans')) {
    for (const l of await loans.instalmentsDue(ctx, until)) out({ date: l.dueDate, kind: 'loan', name: l.name, number: null, refId: l.loanId, amount: l.amount });
  }
  if (await settingsService.isFeatureEnabled(ctx.client, ctx.companyId, EXPENSE_RECURRING_FEATURE)) {
    for (const r of await recurringExpenses.paymentsPlanned(ctx, until)) out({ date: r.date, kind: 'recurring', name: r.name, number: null, refId: r.profileId, amount: r.amount });
  }
  for (const item of await repo.listItems(ctx)) {
    for (const date of itemDates(item, today, until)) entries.push({ date, kind: 'planned', direction: item.direction, name: item.name, number: null, refId: item.id, amount: item.amount, late: false });
  }
  entries.sort((a, b) => a.date.localeCompare(b.date) || a.direction.localeCompare(b.direction) || a.name.localeCompare(b.name) || a.refId.localeCompare(b.refId));

  const opening = await accountingReports.moneyBalanceAsOf(ctx, today);
  const days = dailyBalances(opening, entries, today, CASH_PLAN_DAYS);
  return {
    today,
    until,
    opening,
    closing: days[days.length - 1]!.balance,
    totalIn: sum(entries.filter((e) => e.direction === 'in')),
    totalOut: sum(entries.filter((e) => e.direction === 'out')),
    ...lowPoints(days, settings.minBalance),
    lateFromCustomers: { count: lateFromCustomers.length, amount: sum(lateFromCustomers) },
    settings,
    days,
    weeks: weekly(days),
    entries,
  };
}

/** For the daily check: the first day under the limit, or null when all is well or the company did not ask to be warned. */
export async function firstLowDay(ctx: ModuleCtx): Promise<string | null> {
  if (!(await settingsOf(ctx)).warn) return null;
  return (await plan(ctx)).firstBelow?.date ?? null;
}

const itemView = (r: repo.ItemRow): CashItemView => {
  const today = todayIst();
  // A yearly item is at most a year (and a leap day) away.
  return { id: r.id, name: r.name, direction: r.direction, amount: r.amount, repeat: r.repeat, startsOn: r.startsOn, endsOn: r.endsOn, nextOn: itemDates(r, today, addDays(r.startsOn > today ? r.startsOn : today, 366))[0] ?? null, version: r.version };
};
const itemValues = (ctx: ModuleCtx, b: CashItemBody) => ({
  name: b.name,
  direction: b.direction,
  amount: b.amount,
  repeat: b.repeat,
  starts_on: b.startsOn,
  ends_on: b.repeat === 'once' ? null : b.endsOn,
  updated_by: ctx.actor.userId,
});

export async function listItems(ctx: ModuleCtx): Promise<CashItemList> {
  return { items: (await repo.listItems(ctx)).map(itemView) };
}

export async function createItem(ctx: ModuleCtx, body: CashItemBody): Promise<CashItemView> {
  const id = await insertRow(ctx, 'cash_plan_items', { ...itemValues(ctx, body), created_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.CASH_PLAN_ITEM_SAVED, 'cash_plan_item', id, { name: body.name, direction: body.direction, amount: money(body.amount), repeat: body.repeat });
  return itemView(found(await repo.findItem(ctx, id)));
}

async function lockItem(ctx: ModuleCtx, id: string, version: number): Promise<repo.ItemRow> {
  await lockOn(ctx, `cash-plan-item:${id}`);
  const row = found(await repo.findItem(ctx, id));
  assertRecordVersion(row.version, version);
  return row;
}

export async function updateItem(ctx: ModuleCtx, id: string, body: CashItemUpdateBody): Promise<CashItemView> {
  await lockItem(ctx, id, body.version);
  await updateRow(ctx, 'cash_plan_items', id, itemValues(ctx, body));
  await auditModule(ctx, AUDIT_ACTIONS.CASH_PLAN_ITEM_SAVED, 'cash_plan_item', id, { name: body.name, direction: body.direction, amount: money(body.amount), repeat: body.repeat });
  return itemView(found(await repo.findItem(ctx, id)));
}

export async function removeItem(ctx: ModuleCtx, id: string, version: number): Promise<CashItemList> {
  const row = await lockItem(ctx, id, version);
  await updateRow(ctx, 'cash_plan_items', id, { removed_at: new Date(), updated_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.CASH_PLAN_ITEM_REMOVED, 'cash_plan_item', id, { name: row.name });
  return listItems(ctx);
}

export async function saveSettings(ctx: ModuleCtx, body: CashPlanSettingsBody): Promise<CashPlanSettingsView> {
  await lockOn(ctx, 'cash-plan-settings');
  const row = await repo.findSettings(ctx);
  assertRecordVersion(row?.version ?? 0, body.version);
  const values = { min_balance: body.minBalance, customer_delay_days: body.customerDelayDays, warn: body.warn, updated_by: ctx.actor.userId };
  const id = row?.id ?? (await insertRow(ctx, 'cash_plan_settings', { ...values, created_by: ctx.actor.userId }));
  if (row) await updateRow(ctx, 'cash_plan_settings', id, values);
  await auditModule(ctx, AUDIT_ACTIONS.CASH_PLAN_SETTINGS_SAVED, 'cash_plan_settings', id, { minBalance: money(body.minBalance), customerDelayDays: body.customerDelayDays, warn: body.warn });
  return settingsOf(ctx);
}
