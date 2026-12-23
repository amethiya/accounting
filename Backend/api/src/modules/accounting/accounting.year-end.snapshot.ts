import { Decimal } from 'decimal.js';
import { createHash } from 'node:crypto';

import * as reports from './accounting.reports.service.js';
import type { AccountingCtx } from './accounting.types.js';
import type { ClosingSnapshot } from './accounting.year-end.repository.js';
import * as mastersService from '../masters/masters.service.js';

/**
 * T-2002 D5: what exactly was closed. Balance-sheet ledgers carry their cumulative balance, income and expense ledgers the
 * year's own. The evidence for the close and the source of the carry-forward check.
 */
export async function buildSnapshot(ctx: AccountingCtx, asOf: string, result: { netProfit: Decimal; closingStock: string }): Promise<ClosingSnapshot> {
  const ledgers = await mastersService.listReportLedgers(ctx.client, ctx.companyId);
  const balances = await reports.ledgerBalancesAsOf(ctx, ledgers.map((l) => l.id), asOf);
  let debit = new Decimal(0);
  let credit = new Decimal(0);
  const rows: ClosingSnapshot['ledgers'] = [];
  for (const l of ledgers) {
    const closing = new Decimal(balances.get(l.id) ?? '0');
    if (closing.isZero()) continue;
    if (closing.isNegative()) credit = credit.plus(closing.abs());
    else debit = debit.plus(closing);
    rows.push({ ledgerId: l.id, name: l.name, groupId: l.groupId, nature: l.nature, closing: closing.toFixed(2) });
  }
  rows.sort((a, b) => a.ledgerId.localeCompare(b.ledgerId));
  return {
    version: 1,
    asOf,
    netProfit: result.netProfit.toFixed(2),
    closingStock: result.closingStock,
    ledgers: rows,
    totals: { debit: debit.toFixed(2), credit: credit.toFixed(2) },
  };
}

/** SHA-256 of the canonical JSON: keys sorted at every level (jsonb does not keep key order). */
export function snapshotHash(snapshot: ClosingSnapshot): string {
  const canonical = (value: unknown): string => {
    if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
    if (value !== null && typeof value === 'object') {
      return `{${Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
    }
    return JSON.stringify(value);
  };
  return createHash('sha256').update(canonical(snapshot)).digest('hex');
}
