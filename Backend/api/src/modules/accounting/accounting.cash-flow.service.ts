import type { CashFlowQuery, CashFlowResponse, CashFlowRow, ReportWarning } from '@books/shared';
import { Decimal } from 'decimal.js';

import {
  CASH_FLOW_CLASSIFICATION,
  CASH_FLOW_CLASSIFICATION_VERSION,
  CASH_FLOW_GROUP_ORDER,
  CASH_FLOW_USER_GROUP_FALLBACK,
  type CashFlowBucket,
} from './accounting.cash-flow.classification.js';
import * as reports from './accounting.reports.repository.js';
import { ledgerAmountsForRange, loadBooks, profitAndLoss } from './accounting.reports.service.js';
import { financialYearOf, isValidIsoDate } from './accounting.rules.js';
import type { AccountingCtx } from './accounting.types.js';
import { AppError } from '../../common/errors.js';
import * as mastersService from '../masters/masters.service.js';

/**
 * T-1705: the cash flow statement, indirect method (Q-ACC-04 A, Q-RPT-03 A). The numbers are the trial balance's
 * per-ledger amounts and the P&L's net profit and stock, never new SQL, so it cannot disagree with them. Sign: positive
 * = cash in. Inside one FY the statement reconciles by construction (see the ticket's Identity); `difference` proves it.
 */
const ZERO = new Decimal(0);

interface LineGroup {
  id: string;
  name: string;
  /** Position inside its section: system groups by table order, user groups after them. */
  order: number;
  userDefined: boolean;
}

/** T-6701: what the fund flow statement needs beside the statement itself, from the same reading of the books. */
export interface CashFlowWorking {
  response: CashFlowResponse;
  /** Every current asset, current liability and cash ledger, with its signed balances (a debit is positive). */
  workingCapital: { ledgerId: string; name: string; nature: string; opening: Decimal; closing: Decimal }[];
  /** Sum of the non-cash counter lines on current assets and liabilities, such as a provision for bad debts (a debit is positive). */
  counterOnWorkingCapital: Decimal;
}

export async function cashFlow(ctx: AccountingCtx, query: CashFlowQuery): Promise<CashFlowResponse> {
  return (await cashFlowWorking(ctx, query)).response;
}

export async function cashFlowWorking(ctx: AccountingCtx, query: CashFlowQuery): Promise<CashFlowWorking> {
  const { dateFrom, dateTo } = query;
  const issues: Record<string, { code: 'DATE_INVALID' | 'DATE_RANGE_INVALID' }[]> = {};
  if (!isValidIsoDate(dateFrom)) issues.dateFrom = [{ code: 'DATE_INVALID' }];
  if (!isValidIsoDate(dateTo)) issues.dateTo = [{ code: 'DATE_INVALID' }];
  if (Object.keys(issues).length === 0 && dateFrom > dateTo) issues.dateTo = [{ code: 'DATE_RANGE_INVALID' }];
  if (Object.keys(issues).length > 0) throw new AppError('ACCOUNTING_RANGE_INVALID', undefined, { fieldIssues: issues });

  const books = await loadBooks(ctx);
  const fy = financialYearOf(dateFrom, books.startMonth);
  if (dateTo > fy.endDate) {
    throw new AppError('ACCOUNTING_RANGE_SPANS_FY', { fyLabel: fy.label }, { fieldIssues: { dateTo: [{ code: 'DATE_RANGE_INVALID' }] } });
  }

  const [{ ledgers, ledgerAmounts }, groups, systemGroups, pnl] = await Promise.all([
    ledgerAmountsForRange(ctx, books, { dateFrom, dateTo }),
    mastersService.listReportGroups(ctx.client, ctx.companyId),
    mastersService.listSystemGroupIds(ctx.client, ctx.companyId),
    profitAndLoss(ctx, { dateFrom, dateTo, columns: 'total', showZero: false }),
  ]);

  // ---- D3: the line group and bucket of every ledger.
  const keyOfGroup = new Map<string, string>();
  for (const [key, id] of Object.entries(systemGroups)) keyOfGroup.set(id, key);
  const groupById = new Map(groups.map((g) => [g.id, g]));
  const classify = (ledger: mastersService.ReportLedger): { bucket: CashFlowBucket; line: LineGroup | null; unclassified: boolean } => {
    if (ledger.nature === 'income' || ledger.nature === 'expense') return { bucket: 'profit_and_loss', line: null, unclassified: false };
    let cursor = groupById.get(ledger.groupId);
    let root = cursor;
    while (cursor) {
      const key = keyOfGroup.get(cursor.id);
      if (key !== undefined) {
        const bucket = CASH_FLOW_CLASSIFICATION[key as keyof typeof CASH_FLOW_CLASSIFICATION];
        if (bucket !== undefined) {
          const order = CASH_FLOW_GROUP_ORDER.indexOf(key);
          return { bucket, line: { id: cursor.id, name: cursor.name, order, userDefined: false }, unclassified: false };
        }
      }
      root = cursor;
      cursor = cursor.parentId ? groupById.get(cursor.parentId) : undefined;
    }
    const bucket = CASH_FLOW_USER_GROUP_FALLBACK[ledger.nature];
    const line = root ? { id: root.id, name: root.name, order: CASH_FLOW_GROUP_ORDER.length, userDefined: true } : null;
    return { bucket, line, unclassified: true };
  };
  const classOf = new Map(ledgers.map((l) => [l.id, classify(l)]));

  // ---- D7: non-cash add-backs and the counter lines that leave the balance-sheet changes.
  const flagged = ledgers.filter((l) => l.isNonCashExpense && l.nature === 'expense');
  const flaggedIds = new Set(flagged.map((l) => l.id));
  const lines = await reports.nonCashCounterLines(ctx.client, ctx.companyId, { from: dateFrom, to: dateTo }, [...flaggedIds]);
  const byVoucher = new Map<string, typeof lines>();
  for (const line of lines) {
    const list = byVoucher.get(line.voucherId) ?? [];
    list.push(line);
    byVoucher.set(line.voucherId, list);
  }
  const addBack = new Map<string, Decimal>(); // flagged ledger id -> add-back
  const counterOn = new Map<string, Decimal>(); // ledger id -> Σ counter lines removed from its change
  for (const voucherLines of byVoucher.values()) {
    const counters = voucherLines.filter((l) => {
      const c = classOf.get(l.ledgerId);
      return c !== undefined && c.bucket !== 'cash' && c.bucket !== 'profit_and_loss';
    });
    if (counters.length === 0) continue;
    let total = ZERO;
    for (const c of counters) {
      const amount = new Decimal(c.amount);
      total = total.plus(amount);
      counterOn.set(c.ledgerId, (counterOn.get(c.ledgerId) ?? ZERO).plus(amount));
    }
    const amount = total.negated();
    const flaggedLines = voucherLines.filter((l) => flaggedIds.has(l.ledgerId));
    // Proportion to the flagged ledgers' debits; the last takes the remainder.
    const weights = new Map<string, Decimal>();
    for (const f of flaggedLines) {
      const w = Decimal.max(new Decimal(f.amount), ZERO);
      weights.set(f.ledgerId, (weights.get(f.ledgerId) ?? ZERO).plus(w));
    }
    const ids = [...weights.keys()];
    const weightSum = [...weights.values()].reduce((a, b) => a.plus(b), ZERO);
    let allocated = ZERO;
    ids.forEach((id, i) => {
      const share =
        i === ids.length - 1
          ? amount.minus(allocated)
          : weightSum.isZero()
            ? ZERO
            : amount.times(weights.get(id)!).div(weightSum).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      allocated = allocated.plus(share);
      addBack.set(id, (addBack.get(id) ?? ZERO).plus(share));
    });
  }

  // T-2002: the year-end profit transfer moves no cash; without this it would show as two equal and opposite financing lines.
  for (const [ledgerId, amount] of await reports.yearEndTransferByLedger(ctx.client, ctx.companyId, { from: dateFrom, to: dateTo })) {
    counterOn.set(ledgerId, (counterOn.get(ledgerId) ?? ZERO).plus(amount));
  }

  const adjustments: CashFlowRow[] = [];
  for (const l of [...flagged].sort(byName)) {
    const amount = addBack.get(l.id) ?? ZERO;
    if (amount.isZero() && !query.showZero) continue;
    adjustments.push({ kind: 'nonCash', id: `noncash-${l.id}`, parentId: null, name: l.name, depth: 0, ledgerId: l.id, amount: amount.toFixed(2) });
  }
  const addBackTotal = [...addBack.values()].reduce((a, b) => a.plus(b), ZERO);

  // ---- D4/D6: cash effect of every balance-sheet ledger = -(closing - opening), counter lines removed.
  interface Entry { ledger: mastersService.ReportLedger; effect: Decimal; line: LineGroup }
  const sections: Record<'operating' | 'investing' | 'financing', Map<string, { line: LineGroup; entries: Entry[] }>> = {
    operating: new Map(), investing: new Map(), financing: new Map(),
  };
  const cashLedgers: CashFlowResponse['cash']['ledgers'] = [];
  let cashOpening = ZERO;
  let cashClosing = ZERO;
  const unclassifiedGroups = new Map<string, string>();
  let fixedAssetsMovement = ZERO;
  const workingCapitalLedgers: CashFlowWorking['workingCapital'] = [];
  let counterOnWorkingCapital = ZERO;
  for (const l of ledgers) {
    const c = classOf.get(l.id)!;
    const a = ledgerAmounts.get(l.id)!;
    if (c.bucket === 'cash' || c.bucket === 'operating') {
      workingCapitalLedgers.push({ ledgerId: l.id, name: l.name, nature: l.nature, opening: a.opening, closing: a.closing });
      if (c.bucket === 'operating') counterOnWorkingCapital = counterOnWorkingCapital.plus(counterOn.get(l.id) ?? ZERO);
    }
    if (c.bucket === 'cash') {
      cashOpening = cashOpening.plus(a.opening);
      cashClosing = cashClosing.plus(a.closing);
      if (query.showZero || !a.opening.isZero() || !a.closing.isZero() || !a.debit.isZero() || !a.credit.isZero()) {
        cashLedgers.push({ ledgerId: l.id, name: l.name, opening: a.opening.toFixed(2), closing: a.closing.toFixed(2) });
      }
      continue;
    }
    if (c.bucket === 'profit_and_loss' || !c.line) continue;
    const change = a.closing.minus(a.opening).minus(counterOn.get(l.id) ?? ZERO);
    const effect = change.negated();
    if (c.line.id && !c.line.userDefined && keyOfGroup.get(c.line.id) === 'fixed_assets') fixedAssetsMovement = fixedAssetsMovement.plus(a.credit);
    if (c.unclassified && !effect.isZero()) unclassifiedGroups.set(c.line.id, c.line.name);
    const bucketMap = sections[c.bucket as 'operating' | 'investing' | 'financing'];
    const slot = bucketMap.get(c.line.id) ?? { line: c.line, entries: [] };
    slot.entries.push({ ledger: l, effect, line: c.line });
    bucketMap.set(c.line.id, slot);
  }
  cashLedgers.sort((x, y) => x.name.localeCompare(y.name, 'en', { sensitivity: 'base' }));

  const buildRows = (map: Map<string, { line: LineGroup; entries: Entry[] }>): { rows: CashFlowRow[]; total: Decimal } => {
    const rows: CashFlowRow[] = [];
    let total = ZERO;
    const slots = [...map.values()].sort((x, y) => x.line.order - y.line.order || byName(x.line, y.line));
    for (const slot of slots) {
      const groupTotal = slot.entries.reduce((s, e) => s.plus(e.effect), ZERO);
      total = total.plus(groupTotal);
      const shown = [...slot.entries].filter((e) => query.showZero || !e.effect.isZero()).sort((x, y) => byName(x.ledger, y.ledger));
      if (shown.length === 0 && !query.showZero) continue;
      rows.push({ kind: 'group', id: slot.line.id, parentId: null, name: slot.line.name, depth: 0, amount: groupTotal.toFixed(2) });
      for (const e of shown) {
        rows.push({ kind: 'ledger', id: e.ledger.id, parentId: slot.line.id, name: e.ledger.name, depth: 1, ledgerId: e.ledger.id, amount: e.effect.toFixed(2) });
      }
    }
    return { rows, total };
  };

  // ---- D8: stock change (opening - closing) is a working-capital row.
  const stockOpening = new Decimal(pnl.stock.opening[0] ?? '0');
  const stockClosing = new Decimal(pnl.stock.closing[0] ?? '0');
  const stockChange = stockOpening.minus(stockClosing);
  const hasStock = !stockOpening.isZero() || !stockClosing.isZero();
  const stockRows: CashFlowRow[] =
    !stockChange.isZero() || (query.showZero && hasStock)
      ? [{ kind: 'stock', id: 'stock-change', parentId: null, name: 'Change in stock', labelKey: 'row.stockChange', depth: 0, amount: stockChange.toFixed(2) }]
      : [];

  const operatingBuilt = buildRows(sections.operating);
  const investing = buildRows(sections.investing);
  const financing = buildRows(sections.financing);

  const netProfit = new Decimal(pnl.netProfit[0] ?? '0');
  const beforeWorkingCapital = netProfit.plus(addBackTotal);
  const workingCapital = [...stockRows, ...operatingBuilt.rows];
  const operatingTotal = beforeWorkingCapital.plus(stockChange).plus(operatingBuilt.total);
  const netChange = operatingTotal.plus(investing.total).plus(financing.total);

  // ---- D10: the check.
  const difference = netChange.minus(cashClosing.minus(cashOpening));
  const balanced = difference.isZero();
  if (!balanced) {
    console.error('Cash flow does not reconcile; this is a bug.', {
      companyId: ctx.companyId,
      range: [dateFrom, dateTo],
      netChange: netChange.toFixed(2),
      cashOpening: cashOpening.toFixed(2),
      cashClosing: cashClosing.toFixed(2),
      difference: difference.toFixed(2),
    });
  }

  // ---- warnings (D3, D8, D11).
  const warnings: ReportWarning[] = pnl.meta.warnings.filter((w) => w.code === 'REPORTS_STOCK_COST_MISSING');
  if (unclassifiedGroups.size > 0) {
    const names = [...unclassifiedGroups.values()].sort();
    warnings.push({ code: 'REPORTS_CASH_FLOW_UNCLASSIFIED_GROUP', params: { count: String(names.length), names: names.slice(0, 5).join(', ') } });
  }
  if (flagged.length === 0 && fixedAssetsMovement.isPositive()) {
    warnings.push({ code: 'REPORTS_CASH_FLOW_NO_NON_CASH_LEDGER', params: {} });
  }

  const response: CashFlowResponse = {
    meta: { key: 'cash_flow', generatedAt: new Date().toISOString(), range: { from: dateFrom, to: dateTo }, currency: 'INR', warnings },
    range: { dateFrom, dateTo, fyLabel: fy.label },
    classificationVersion: CASH_FLOW_CLASSIFICATION_VERSION,
    operating: {
      netProfit: netProfit.toFixed(2),
      adjustments,
      beforeWorkingCapital: beforeWorkingCapital.toFixed(2),
      workingCapital,
      total: operatingTotal.toFixed(2),
    },
    investing: { rows: investing.rows, total: investing.total.toFixed(2) },
    financing: { rows: financing.rows, total: financing.total.toFixed(2) },
    netChange: netChange.toFixed(2),
    cash: { opening: cashOpening.toFixed(2), closing: cashClosing.toFixed(2), ledgers: cashLedgers },
    stock: { opening: stockOpening.toFixed(2), closing: stockClosing.toFixed(2), costMissingCount: pnl.stock.costMissingCount },
    difference: difference.toFixed(2),
    balanced,
  };
  return { response, workingCapital: workingCapitalLedgers, counterOnWorkingCapital };
}

function byName(x: { name: string }, y: { name: string }): number {
  return x.name.localeCompare(y.name, 'en', { sensitivity: 'base' });
}
