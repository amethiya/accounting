import { Decimal } from 'decimal.js';

import * as reports from './accounting.reports.repository.js';
import { appropriationLedgerId, balanceSheet, financialYearOf, ledgerAmountsForRange, loadBooks, signedOpening } from './accounting.reports.service.js';
import { addDays, type FyBounds } from './accounting.rules.js';
import { cachedStock } from './accounting.stock-valuer.js';
import type { AccountingCtx } from './accounting.types.js';
import { getEntityType } from './accounting.year-end.repository.js';
import * as mastersService from '../masters/masters.service.js';

/**
 * T-5801 - what the balance sheet in the CA format is built from: the figures of `balanceSheet()` itself (so the two can
 * never disagree), as a flat list with every amount debit positive, and the year's movements of single ledgers for the notes.
 */
const ZERO = new Decimal(0);

export type CaEntryKind = 'ledger' | 'stock' | 'profit_previous' | 'profit_current' | 'profit_transferred' | 'difference';

export interface CaEntry {
  kind: CaEntryKind;
  /** The ledger's id; the kind for a computed line. */
  id: string;
  name: string;
  groupName: string;
  nature: 'asset' | 'liability';
  /** Key of the nearest group above the ledger that the product itself made (`secured_loans`, `sundry_debtors`, ...). */
  groupKey: string | null;
  /** Debit positive, one for each column. The entries of a column always add up to zero. */
  amounts: Decimal[];
}

export interface CaBooks {
  financialYear: FyBounds;
  columns: { key: 'asOf' | 'previous'; asOf: string; basis: 'books' | 'opening' }[];
  entries: CaEntry[];
  entityType: Awaited<ReturnType<typeof getEntityType>>;
  meta: Awaited<ReturnType<typeof balanceSheet>>['meta'];
}

/** The nearest system group at or above a group. */
function systemKeyFinder(groups: mastersService.ReportGroup[], systemGroups: Record<string, string>): (groupId: string) => string | null {
  const parentOf = new Map(groups.map((g) => [g.id, g.parentId]));
  const keyOf = new Map(Object.entries(systemGroups).map(([key, id]) => [id, key]));
  return (groupId) => {
    let cursor: string | null = groupId;
    for (let hops = 0; cursor !== null && hops < 64; hops += 1) {
      const key = keyOf.get(cursor);
      if (key) return key;
      cursor = parentOf.get(cursor) ?? null;
    }
    return null;
  };
}

/**
 * The books as at `asOf` beside the last day of the year before. When the books start on the first day of this very year,
 * last year is the opening balances: they are last year's closing figures. When they start in the middle of it, there is
 * no last year to show.
 */
export async function caFormatBooks(ctx: AccountingCtx, asOf: string): Promise<CaBooks> {
  const books = await loadBooks(ctx);
  const financialYear = financialYearOf(asOf, books.startMonth);
  // Typing a year into the date box asks for the years 0002, 0020 and 0202 on the way; those have no year before to work out.
  const previousDate = asOf < books.booksStartDate ? '' : addDays(financialYear.startDate, -1);
  const previous: 'books' | 'opening' | null = previousDate >= books.booksStartDate ? 'books' : financialYear.startDate === books.booksStartDate ? 'opening' : null;

  const sheet = await balanceSheet(ctx, { asOf, ...(previous === 'books' ? { compareAsOf: previousDate } : {}), showZero: true });
  const [ledgers, groups, systemGroups, appropriationId, entityType] = [
    await mastersService.listReportLedgers(ctx.client, ctx.companyId),
    await mastersService.listReportGroups(ctx.client, ctx.companyId),
    await mastersService.listSystemGroupIds(ctx.client, ctx.companyId),
    await appropriationLedgerId(ctx),
    await getEntityType(ctx.client, ctx.companyId),
  ];
  const keyFor = systemKeyFinder(groups, systemGroups);
  const byId = new Map(ledgers.map((l) => [l.id, l]));
  const signed = (amounts: string[], side: 'asset' | 'liability'): Decimal[] => amounts.map((a) => (side === 'asset' ? new Decimal(a) : new Decimal(a).negated()));

  const entries: CaEntry[] = [];
  for (const [side, rows] of [['liability', sheet.liabilities], ['asset', sheet.assets]] as const) {
    for (const row of rows) {
      const ledger = row.ledgerId ? byId.get(row.ledgerId) : undefined;
      if (row.kind !== 'ledger' || !ledger) continue;
      entries.push({ kind: 'ledger', id: ledger.id, name: ledger.name, groupName: ledger.groupName, nature: side, groupKey: keyFor(ledger.groupId), amounts: signed(row.amounts, side) });
    }
  }
  const computed = (kind: CaEntryKind, nature: 'asset' | 'liability', amounts: Decimal[]): void => {
    entries.push({ kind, id: kind, name: '', groupName: '', nature, groupKey: null, amounts });
  };
  const transferred = sheet.liabilities.find((r) => r.id === 'pnl-transferred')?.amounts ?? sheet.columns.map(() => '0');
  computed('stock', 'asset', signed(sheet.stock.closing, 'asset'));
  computed('profit_previous', 'liability', signed(sheet.profitAndLoss.previousYears, 'liability'));
  computed('profit_current', 'liability', signed(sheet.profitAndLoss.currentPeriod, 'liability'));
  computed('profit_transferred', 'liability', signed(transferred, 'liability'));
  computed('difference', 'asset', (sheet.openingDifference?.amounts ?? sheet.columns.map(() => '0')).map((a) => new Decimal(a)));

  if (previous === 'opening') {
    const openings = new Map(ledgers.map((l) => [l.id, signedOpening(l.openingBalance, l.openingDrCr)]));
    const stock = new Decimal((await cachedStock(ctx).opening(books.booksStartDate)).value);
    const profit = ledgers.filter((l) => l.nature === 'income' || l.nature === 'expense').reduce((sum, l) => sum.plus(openings.get(l.id)!), ZERO);
    const total = [...openings.values()].reduce((sum, v) => sum.plus(v), stock);
    const byKind: Record<Exclude<CaEntryKind, 'ledger'>, Decimal> = {
      stock,
      profit_previous: profit,
      profit_current: ZERO,
      profit_transferred: (appropriationId ? openings.get(appropriationId) : undefined) ?? ZERO,
      difference: total.negated(),
    };
    for (const e of entries) e.amounts.push(e.kind === 'ledger' ? openings.get(e.id)! : byKind[e.kind]);
  }

  return {
    financialYear,
    columns: [
      { key: 'asOf', asOf, basis: 'books' },
      ...(previous ? [{ key: 'previous' as const, asOf: previousDate, basis: previous }] : []),
    ],
    entries,
    entityType,
    meta: sheet.meta,
  };
}

export interface CaMovement {
  debit: Decimal;
  credit: Decimal;
  /** The journal that hands the year's profit to the owners. */
  isYearEndTransfer: boolean;
  /** The ledgers on the other side of the voucher. */
  contra: mastersService.ReportLedger[];
}
export interface CaLedgerYear {
  opening: Decimal;
  closing: Decimal;
  movements: CaMovement[];
}

/** Opening, entries and closing (debit positive) of some balance-sheet ledgers, inside one financial year. */
export async function caLedgerYears(ctx: AccountingCtx, range: { dateFrom: string; dateTo: string }, ledgerIds: string[]): Promise<Map<string, CaLedgerYear>> {
  if (ledgerIds.length === 0) return new Map();
  const { ledgers, ledgerAmounts } = await ledgerAmountsForRange(ctx, await loadBooks(ctx), range);
  const byId = new Map(ledgers.map((l) => [l.id, l]));
  const out = new Map<string, CaLedgerYear>();
  for (const id of ledgerIds) {
    const a = ledgerAmounts.get(id);
    if (a) out.set(id, { opening: a.opening, closing: a.closing, movements: [] });
  }
  for (const line of await reports.listMovementsWithContra(ctx.client, ctx.companyId, { from: range.dateFrom, to: range.dateTo, ledgerIds })) {
    out.get(line.ledgerId)?.movements.push({
      debit: new Decimal(line.debit),
      credit: new Decimal(line.credit),
      isYearEndTransfer: line.sourceType === 'year_end_close',
      contra: line.contraLedgerIds.flatMap((id) => byId.get(id) ?? []),
    });
  }
  return out;
}
