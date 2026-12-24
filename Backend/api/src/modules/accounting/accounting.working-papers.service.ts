import { Decimal } from 'decimal.js';

import { peekLedgerDefaults } from './accounting.ledger-defaults.js';
import * as reports from './accounting.reports.repository.js';
import { groupInSubtree, ledgerAmountsForRange, ledgerBalancesAsOf, loadBooks } from './accounting.reports.service.js';
import { cachedStock } from './accounting.stock-valuer.js';
import type { AccountingCtx, FinancialYear } from './accounting.types.js';
import { listCapitalLedgers } from './accounting.year-end.target.js';
import * as mastersService from '../masters/masters.service.js';

/**
 * T-2005: the reads behind the income-tax working papers that no screen has. The amounts come from the trial balance's own
 * per-ledger function, so a schedule cannot differ from the statements. Balances are signed, debit positive.
 */
type Year = Pick<FinancialYear, 'startDate' | 'endDate'>;
const ZERO = new Decimal(0);

export interface ScheduleAmounts {
  opening: Decimal;
  debit: Decimal;
  credit: Decimal;
  closing: Decimal;
}

export interface ScheduleRow extends ScheduleAmounts {
  /** `stock` is the computed stock, which has no ledger. */
  kind: 'group' | 'ledger' | 'stock';
  depth: number;
  name: string;
}

export interface ScheduleBlock {
  nature: 'asset' | 'liability' | 'income' | 'expense';
  /** The primary group first, then everything under it. */
  rows: ScheduleRow[];
  total: ScheduleAmounts;
}

const NATURE_ORDER = { liability: 0, asset: 1, income: 2, expense: 3 } as const;
const byName = (a: { name: string }, b: { name: string }): number => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });

/**
 * One block per primary group. As on the balance sheet, stock-in-hand closes at the closing stock, and the profit
 * transferred at year end is left out of Reserves & Surplus (it belongs to the Profit & Loss A/c lines).
 */
export async function schedules(ctx: AccountingCtx, fy: Year): Promise<ScheduleBlock[]> {
  const books = await loadBooks(ctx);
  const { ledgers, ledgerAmounts } = await ledgerAmountsForRange(ctx, books, { dateFrom: fy.startDate, dateTo: fy.endDate });
  const groups = await mastersService.listReportGroups(ctx.client, ctx.companyId);
  const keys = await mastersService.listSystemGroupIds(ctx.client, ctx.companyId);
  const appropriationId = (await peekLedgerDefaults(ctx, ['pnl_appropriation'])).pnl_appropriation?.id ?? null;
  const stock = cachedStock(ctx);
  const stockOpening = new Decimal((await stock.opening(fy.startDate)).value);
  const stockClosing = new Decimal((await stock.closing(fy.endDate)).value);

  const isZero = (a: ScheduleAmounts): boolean => a.opening.isZero() && a.debit.isZero() && a.credit.isZero() && a.closing.isZero();
  const walk = (group: mastersService.ReportGroup, depth: number): { rows: ScheduleRow[]; total: ScheduleAmounts } => {
    const total: ScheduleAmounts = { opening: ZERO, debit: ZERO, credit: ZERO, closing: ZERO };
    const rows: ScheduleRow[] = [];
    const add = (a: ScheduleAmounts): void => {
      total.opening = total.opening.plus(a.opening);
      total.debit = total.debit.plus(a.debit);
      total.credit = total.credit.plus(a.credit);
      total.closing = total.closing.plus(a.closing);
    };
    for (const child of groups.filter((g) => g.parentId === group.id).sort(byName)) {
      const sub = walk(child, depth + 1);
      add(sub.total);
      rows.push(...sub.rows);
    }
    for (const l of ledgers.filter((x) => x.groupId === group.id && x.id !== appropriationId).sort(byName)) {
      const a = ledgerAmounts.get(l.id)!;
      if (isZero(a)) continue;
      add(a);
      rows.push({ kind: 'ledger', depth: depth + 1, name: l.name, ...a });
    }
    if (group.id === keys.stock_in_hand && !(stockOpening.isZero() && stockClosing.isZero())) {
      const a: ScheduleAmounts = { opening: stockOpening, debit: ZERO, credit: ZERO, closing: stockClosing };
      add(a);
      rows.push({ kind: 'stock', depth: depth + 1, name: '', ...a });
    }
    // A group whose ledgers cancel out still shows; one without any row does not.
    return { rows: rows.length === 0 ? [] : [{ kind: 'group', depth, name: group.name, ...total }, ...rows], total };
  };

  return groups
    .filter((g) => g.parentId === null)
    .sort((a, b) => NATURE_ORDER[a.nature] - NATURE_ORDER[b.nature] || byName(a, b))
    .map((g) => ({ nature: g.nature, ...walk(g, 0) }))
    .filter((b) => b.rows.length > 0);
}

export interface CapitalAccountRow {
  name: string;
  /** Credit positive from here on, the way a capital account is read. */
  opening: Decimal;
  introduced: Decimal;
  /** The year-end transfer: a profit share is positive, a loss share negative. */
  shareOfResult: Decimal;
  drawings: Decimal;
  closing: Decimal;
}

/** Opening + introduced + share of profit - drawings = closing, per capital ledger. */
export async function capitalAccounts(ctx: AccountingCtx, fy: Year): Promise<CapitalAccountRow[]> {
  const books = await loadBooks(ctx);
  const { ledgerAmounts } = await ledgerAmountsForRange(ctx, books, { dateFrom: fy.startDate, dateTo: fy.endDate });
  const transfers = await reports.yearEndTransferByLedger(ctx.client, ctx.companyId, { from: fy.startDate, to: fy.endDate });
  const rows: CapitalAccountRow[] = [];
  for (const l of await listCapitalLedgers(ctx, { includeInactive: true })) {
    const a = ledgerAmounts.get(l.id)!;
    const share = new Decimal(transfers.get(l.id) ?? '0').negated();
    const introduced = a.credit.minus(share.isPositive() ? share : ZERO);
    const drawings = a.debit.minus(share.isNegative() ? share.abs() : ZERO);
    const row = { name: l.name, opening: a.opening.negated(), introduced, shareOfResult: share, drawings, closing: a.closing.negated() };
    if ([row.opening, row.introduced, row.shareOfResult, row.drawings, row.closing].some((v) => !v.isZero())) rows.push(row);
  }
  return rows;
}

/** Closing balance of every ledger under a system group (Sundry Debtors, Sundry Creditors) that has one. */
export async function groupClosings(ctx: AccountingCtx, systemKey: 'sundry_debtors' | 'sundry_creditors', asOf: string): Promise<{ ledgerId: string; name: string; closing: Decimal }[]> {
  const [groups, keys, ledgers] = [
    await mastersService.listReportGroups(ctx.client, ctx.companyId),
    await mastersService.listSystemGroupIds(ctx.client, ctx.companyId),
    await mastersService.listReportLedgers(ctx.client, ctx.companyId),
  ];
  const rootId = keys[systemKey];
  if (!rootId) return [];
  const inGroup = ledgers.filter((l) => groupInSubtree(groups, l.groupId, rootId));
  const balances = await ledgerBalancesAsOf(ctx, inGroup.map((l) => l.id), asOf);
  return inGroup
    .map((l) => ({ ledgerId: l.id, name: l.name, closing: new Decimal(balances.get(l.id) ?? '0') }))
    .filter((l) => !l.closing.isZero())
    .sort((a, b) => b.closing.abs().comparedTo(a.closing.abs()) || byName(a, b));
}

export interface LedgerBookEntry {
  date: string;
  number: string | null;
  type: string;
  narration: string | null;
  debit: string;
  credit: string;
}

export interface LedgerBook {
  name: string;
  groupName: string;
  opening: Decimal;
  debit: Decimal;
  credit: Decimal;
  closing: Decimal;
  /** Null when the entries were not asked for. */
  entries: LedgerBookEntry[] | null;
}

export async function countLedgerEntries(ctx: AccountingCtx, fy: Year): Promise<number> {
  return reports.countPostedLines(ctx.client, ctx.companyId, { from: fy.startDate, to: fy.endDate });
}

/** Every ledger with movement in the year, by group then name, with its entries in posting order. */
export async function ledgerBooks(ctx: AccountingCtx, fy: Year, withEntries: boolean): Promise<LedgerBook[]> {
  const books = await loadBooks(ctx);
  const { ledgers, ledgerAmounts } = await ledgerAmountsForRange(ctx, books, { dateFrom: fy.startDate, dateTo: fy.endDate });
  const entries = withEntries ? await reports.listPostedLinesByLedger(ctx.client, ctx.companyId, { from: fy.startDate, to: fy.endDate }) : null;
  return ledgers
    .filter((l) => {
      const a = ledgerAmounts.get(l.id)!;
      return !a.debit.isZero() || !a.credit.isZero();
    })
    .sort((a, b) => byName({ name: a.groupName }, { name: b.groupName }) || byName(a, b))
    .map((l) => ({ name: l.name, groupName: l.groupName, ...ledgerAmounts.get(l.id)!, entries: entries ? (entries.get(l.id) ?? []) : null }));
}
