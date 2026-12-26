import {
  PROFIT_FIGURE_KEYS,
  TRADING_ACCOUNTS_MAX,
  TRADING_REPORT_ROWS,
  type TradingAccountBody,
  type TradingAccountList,
  type TradingAccountUpdateBody,
  type TradingAccountView,
  type TradingAssignBody,
  type TradingItemQuery,
  type TradingLedgerList,
  type TradingReport,
  type TradingReportQuery,
  type TradingReportRow,
  type TradingSection,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import * as repo from './trading-accounts.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { assertRecordVersion, auditModule, fieldError, found, insertRow, lockOn, money, uniqueName, updateRow, type ModuleCtx } from '../../common/module-kit.js';
import * as reports from '../accounting/accounting.reports.service.js';
import { addDays } from '../accounting/accounting.rules.js';
import * as accounting from '../accounting/accounting.service.js';
import { valuationAsOf } from '../inventory/inventory.valuation.service.js';
import * as masters from '../masters/masters.service.js';
import { purchasesByLedgerAndItem } from '../purchase/purchase.reports.service.js';
import { salesByLedgerAndItem } from '../sales/sales.reports.service.js';

/**
 * A trading account for each line of business. Nothing here posts: the report takes the trading part of the profit and
 * loss account and shares it out, so its columns always add up to that account. A ledger given to a line goes there
 * whole; any other sales or purchase ledger is shared by the items on its bills; stock is shared by item. What cannot
 * be placed stays in a last column of its own rather than being guessed.
 */
const SECTION_OF: Record<string, TradingSection> = { purchase_accounts: 'purchases', direct_expenses: 'directExpenses', sales_accounts: 'sales', direct_income: 'directIncome' };

export const list = async (ctx: ModuleCtx): Promise<TradingAccountList> => ({ data: await repo.listAccounts(ctx) });
const get = async (ctx: ModuleCtx, id: string): Promise<TradingAccountView> => found(await repo.findAccount(ctx, id));

export async function create(ctx: ModuleCtx, body: TradingAccountBody): Promise<TradingAccountView> {
  await lockOn(ctx, 'trading_accounts');
  if ((await repo.listAccounts(ctx)).length >= TRADING_ACCOUNTS_MAX) throw new AppError('TRADING_ACCOUNTS_FULL', { max: TRADING_ACCOUNTS_MAX });
  const id = await uniqueName(body.name, () => insertRow(ctx, 'trading_accounts', { name: body.name, created_by: ctx.actor.userId, updated_by: ctx.actor.userId }));
  await auditModule(ctx, AUDIT_ACTIONS.TRADING_ACCOUNT_SAVED, 'trading_account', id, { name: body.name });
  return get(ctx, id);
}

export async function update(ctx: ModuleCtx, id: string, body: TradingAccountUpdateBody): Promise<TradingAccountView> {
  assertRecordVersion((await get(ctx, id)).version, body.version);
  await uniqueName(body.name, () => updateRow(ctx, 'trading_accounts', id, { name: body.name, status: body.status, updated_by: ctx.actor.userId }));
  await auditModule(ctx, AUDIT_ACTIONS.TRADING_ACCOUNT_SAVED, 'trading_account', id, { name: body.name, status: body.status });
  return get(ctx, id);
}

export const listItems = (ctx: ModuleCtx, query: TradingItemQuery) => repo.listItems(ctx, query);

/** The part of the trading account each ledger belongs to; ledgers outside it are missing. */
async function sectionsOf(ctx: ModuleCtx): Promise<Map<string, { name: string; section: TradingSection; active: boolean }>> {
  const [ledgers, groups, system] = await Promise.all([
    masters.listReportLedgers(ctx.client, ctx.companyId),
    masters.listReportGroups(ctx.client, ctx.companyId),
    masters.listSystemGroupIds(ctx.client, ctx.companyId),
  ]);
  const out = new Map<string, { name: string; section: TradingSection; active: boolean }>();
  for (const l of ledgers) {
    const key = Object.keys(SECTION_OF).find((k) => system[k] !== undefined && reports.groupInSubtree(groups, l.groupId, system[k]));
    if (key) out.set(l.id, { name: l.name, section: SECTION_OF[key]!, active: l.status === 'active' });
  }
  return out;
}

export async function listLedgers(ctx: ModuleCtx): Promise<TradingLedgerList> {
  const [sections, assigned, accounts] = await Promise.all([sectionsOf(ctx), repo.ledgerAssignments(ctx), repo.listAccounts(ctx)]);
  const accountOf = new Map(assigned.map((a) => [a.id, accounts.find((x) => x.id === a.accountId)]));
  const data = [...sections]
    .filter(([id, l]) => l.active || accountOf.has(id))
    .map(([id, l]) => {
      const account = accountOf.get(id);
      return { id, name: l.name, section: l.section, account: account ? { id: account.id, name: account.name } : null };
    });
  return { data };
}

async function targetOf(ctx: ModuleCtx, accountId: string | null): Promise<string | null> {
  if (accountId === null) return null;
  const account = await get(ctx, accountId);
  if (account.status !== 'active') throw fieldError('accountId', 'INACTIVE');
  return account.name;
}

export async function assign(ctx: ModuleCtx, what: 'item' | 'ledger', body: TradingAssignBody): Promise<{ updated: number }> {
  const name = await targetOf(ctx, body.accountId);
  const ids = [...new Set(body.ids)];
  const known = what === 'item' ? new Set((await masters.getItemsByIds(ctx.client, ctx.companyId, ids)).map((i) => i.id)) : await sectionsOf(ctx);
  if (!ids.every((id) => known.has(id))) throw fieldError('ids', 'NOT_FOUND');
  const updated = await repo.assign(ctx, what, ids, body.accountId, ctx.actor.userId ?? null);
  await auditModule(ctx, AUDIT_ACTIONS.TRADING_ACCOUNT_ASSIGNED, 'trading_account', body.accountId ?? ctx.companyId, { kind: what, count: updated, name });
  return { updated };
}

type Amounts = Record<TradingReportRow, Decimal>;
const zero = (): Amounts => Object.fromEntries(TRADING_REPORT_ROWS.map((r) => [r, new Decimal(0)])) as Amounts;
const grossOf = (a: Amounts): Decimal => a.sales.plus(a.directIncome).plus(a.closingStock).minus(a.openingStock).minus(a.purchases).minus(a.directExpenses);
const shown = (a: Amounts): Pick<TradingReport['total'], 'amounts' | 'grossProfit' | 'percent'> => {
  const gross = grossOf(a);
  return {
    amounts: Object.fromEntries(TRADING_REPORT_ROWS.map((r) => [r, money(a[r])])) as Record<TradingReportRow, string>,
    grossProfit: money(gross),
    percent: a.sales.isZero() ? null : gross.div(a.sales.abs()).times(100).toFixed(2),
  };
};

/** Value of each item at the start of the period: its opening entry on the first day of the books, else the day before. */
async function openingByItem(ctx: ModuleCtx, dateFrom: string): Promise<Map<string, string>> {
  const settings = await accounting.getSettings(ctx);
  if (dateFrom > settings.booksStartDate) return byItem(await valuationAsOf(ctx, { asOf: addDays(dateFrom, -1) }));
  const items = await masters.listAllItems(ctx.client, ctx.companyId);
  return new Map(items.filter((i) => i.itemType === 'goods').map((i) => [i.id, new Decimal(i.openingStock).times(i.openingStockRate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2)]));
}
const byItem = (v: { rows: { itemId: string; value: string }[] }) => new Map(v.rows.map((r) => [r.itemId, r.value]));

export async function report(ctx: ModuleCtx, q: TradingReportQuery): Promise<TradingReport> {
  const missing = PROFIT_FIGURE_KEYS.find((key) => !(ctx.permissions as ReadonlySet<string>).has(key));
  if (missing) throw new AppError('RBAC_PERMISSION_MISSING', { permission: missing });
  // Checks the dates too: real, in order and inside one financial year.
  const pnl = await reports.profitAndLoss(ctx, { dateFrom: q.dateFrom, dateTo: q.dateTo, columns: 'total', showZero: false });
  const range = { dateFrom: q.dateFrom, dateTo: q.dateTo };
  const [accounts, itemRows, ledgerRows, sections, sold, bought, opening, closing] = await Promise.all([
    repo.listAccounts(ctx),
    repo.itemAssignments(ctx),
    repo.ledgerAssignments(ctx),
    sectionsOf(ctx),
    salesByLedgerAndItem(ctx, range),
    purchasesByLedgerAndItem(ctx, range),
    openingByItem(ctx, q.dateFrom),
    valuationAsOf(ctx, { asOf: q.dateTo }).then(byItem),
  ]);
  const itemAccount = new Map(itemRows.map((r) => [r.id, r.accountId]));
  const ledgerAccount = new Map(ledgerRows.map((r) => [r.id, r.accountId]));
  const parts = new Map<string, Amounts>(accounts.map((a) => [a.id, zero()]));
  const total = zero();
  const add = (accountId: string | undefined, row: TradingReportRow, amount: Decimal.Value) => {
    const part = accountId === undefined ? undefined : parts.get(accountId);
    if (part) part[row] = part[row].plus(amount);
  };

  for (const l of [...pnl.trading.debit, ...pnl.trading.credit]) {
    if (l.kind !== 'ledger' || l.ledgerId === undefined) continue;
    const section = sections.get(l.ledgerId)?.section;
    if (!section) continue;
    const amount = new Decimal(l.amounts.at(-1) ?? '0');
    total[section] = total[section].plus(amount);
    add(ledgerAccount.get(l.ledgerId), section, amount);
  }
  // A ledger that belongs to no line is shared out by the items on its bills.
  for (const [rows, section] of [[sold, 'sales'], [bought, 'purchases']] as const) {
    for (const r of rows) if (!ledgerAccount.has(r.ledgerId) && sections.get(r.ledgerId)?.section === section && r.itemId) add(itemAccount.get(r.itemId), section, r.amount);
  }
  total.openingStock = new Decimal(pnl.stock.opening.at(-1) ?? '0');
  total.closingStock = new Decimal(pnl.stock.closing.at(-1) ?? '0');
  for (const [itemId, value] of opening) add(itemAccount.get(itemId), 'openingStock', value);
  for (const [itemId, value] of closing) add(itemAccount.get(itemId), 'closingStock', value);

  const rest = zero();
  for (const row of TRADING_REPORT_ROWS) rest[row] = [...parts.values()].reduce((left, p) => left.minus(p[row]), total[row]);
  const used = (a: Amounts) => TRADING_REPORT_ROWS.some((r) => !a[r].isZero());
  const columns: TradingReport['columns'] = accounts
    .filter((a) => a.status === 'active' || used(parts.get(a.id)!))
    .map((a) => ({ id: a.id, name: a.name, ...shown(parts.get(a.id)!) }));
  if (used(rest)) columns.push({ id: null, name: null, ...shown(rest) });
  return { dateFrom: q.dateFrom, dateTo: q.dateTo, columns, total: shown(total), costMissingCount: pnl.stock.costMissingCount };
}
