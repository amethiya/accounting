import type { FundFlowLine, FundFlowQuery, FundFlowResponse, WorkingCapitalLine } from '@books/shared';
import { Decimal } from 'decimal.js';

import { cashFlowWorking } from './accounting.cash-flow.service.js';
import type { AccountingCtx } from './accounting.types.js';

/**
 * T-6701: the fund flow statement. It re-reads nothing: profit, long-term money and every working-capital balance come
 * from the cash flow statement's own working, so the two reports can never disagree. Sources less applications must
 * equal the change in working capital; `difference` proves it.
 */
const ZERO = new Decimal(0);
const total = (rows: { amount: string }[]): Decimal => rows.reduce((s, r) => s.plus(r.amount), ZERO);
const byName = (a: { name: string }, b: { name: string }): number => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });

export async function fundFlow(ctx: AccountingCtx, query: FundFlowQuery): Promise<FundFlowResponse> {
  const { response: cash, workingCapital, counterOnWorkingCapital } = await cashFlowWorking(ctx, query);

  // Funds from operations: profit, the non-cash costs put back, less provisions that sit against current assets (a provision
  // for bad debts lowers working capital, so the profit it lowered must not be put back here).
  const operations: FundFlowLine[] = [
    { id: 'profit', name: '', labelKey: 'profit', amount: cash.operating.netProfit },
    ...cash.operating.adjustments.map((r) => ({ id: r.id, name: r.name, ledgerId: r.ledgerId, amount: r.amount })),
  ];
  if (!counterOnWorkingCapital.isZero()) operations.push({ id: 'provisions', name: '', labelKey: 'provisions', amount: counterOnWorkingCapital.toFixed(2) });
  const funds = new Decimal(cash.operating.beforeWorkingCapital).plus(counterOnWorkingCapital);

  const sources: FundFlowLine[] = [];
  const applications: FundFlowLine[] = [];
  /** Money in is a source; money out is an application, shown without its minus sign. */
  const place = (line: Omit<FundFlowLine, 'amount'>, value: Decimal): void => {
    if (value.isZero()) return;
    (value.isPositive() ? sources : applications).push({ ...line, amount: value.abs().toFixed(2) });
  };
  place({ id: 'funds', name: '', labelKey: 'funds' }, funds);
  const longTerm = [...cash.financing.rows, ...cash.investing.rows].filter((r) => r.kind === 'ledger').sort(byName);
  for (const r of longTerm) place({ id: r.id, name: r.name, ledgerId: r.ledgerId }, new Decimal(r.amount));

  const rows: WorkingCapitalLine[] = [];
  let opening = ZERO;
  let closing = ZERO;
  const add = (line: Pick<WorkingCapitalLine, 'id' | 'name' | 'labelKey' | 'ledgerId' | 'side'>, from: Decimal, to: Decimal): void => {
    opening = opening.plus(from);
    closing = closing.plus(to);
    if (from.isZero() && to.isZero() && !query.showZero) return;
    rows.push({ ...line, opening: from.toFixed(2), closing: to.toFixed(2), change: to.minus(from).toFixed(2) });
  };
  for (const l of [...workingCapital].sort(byName)) {
    add({ id: l.ledgerId, name: l.name, ledgerId: l.ledgerId, side: l.nature === 'liability' ? 'liability' : 'asset' }, l.opening, l.closing);
  }
  add({ id: 'stock', name: '', labelKey: 'stock', side: 'asset' }, new Decimal(cash.stock.opening), new Decimal(cash.stock.closing));

  const net = total(sources).minus(total(applications));
  const change = closing.minus(opening);
  const difference = net.minus(change);
  return {
    meta: { ...cash.meta, key: 'fund_flow' },
    range: cash.range,
    operations: { rows: operations, total: funds.toFixed(2) },
    sources: { rows: sources, total: total(sources).toFixed(2) },
    applications: { rows: applications, total: total(applications).toFixed(2) },
    net: net.toFixed(2),
    workingCapital: { rows, opening: opening.toFixed(2), closing: closing.toFixed(2), change: change.toFixed(2) },
    difference: difference.toFixed(2),
    balanced: difference.isZero(),
  };
}
