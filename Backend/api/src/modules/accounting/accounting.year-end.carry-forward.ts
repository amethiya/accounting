import type { CarryForwardView } from '@books/shared';
import { Decimal } from 'decimal.js';

import * as reports from './accounting.reports.service.js';
import * as repo from './accounting.repository.js';
import { addDays, financialYearOf } from './accounting.rules.js';
import { cachedStock } from './accounting.stock-valuer.js';
import type { AccountingCtx } from './accounting.types.js';
import * as yearRepo from './accounting.year-end.repository.js';
import { AppError } from '../../common/errors.js';
import * as mastersService from '../masters/masters.service.js';

/**
 * T-2002 D9 (Q-YE-02 A): balances are carried forward by computation, never by a voucher. This read proves it: each
 * balance-sheet ledger's closing in the stored snapshot against the balance the books give for the next year's opening now.
 * A difference can only come from a change that got past the lock; it is shown, never fixed.
 */
export async function carryForward(ctx: AccountingCtx, financialYearId: string): Promise<CarryForwardView> {
  const fy = await repo.findFinancialYearById(ctx.client, ctx.companyId, financialYearId, '');
  if (!fy) throw new AppError('YEAR_END_FY_NOT_FOUND');
  const closing = (await yearRepo.listClosings(ctx.client, ctx.companyId, fy.id)).find((c) => c.status === 'closed');
  const snapshot = closing ? await yearRepo.findSnapshot(ctx.client, ctx.companyId, closing.id) : null;
  if (!closing || !snapshot) throw new AppError('YEAR_END_NOT_CLOSED');

  const nextStart = addDays(fy.endDate, 1);
  const next = financialYearOf(nextStart, await repo.getFyStartMonth(ctx.client, ctx.companyId));
  const ledgers = (await mastersService.listReportLedgers(ctx.client, ctx.companyId)).filter((l) => l.nature === 'asset' || l.nature === 'liability');
  const openings = await reports.ledgerBalancesAsOf(ctx, ledgers.map((l) => l.id), addDays(nextStart, -1));
  const closed = new Map(snapshot.ledgers.map((l) => [l.ledgerId, l]));

  let compared = 0;
  const differences: CarryForwardView['differences'] = [];
  for (const l of ledgers) {
    const was = new Decimal(closed.get(l.id)?.closing ?? '0');
    const now = new Decimal(openings.get(l.id) ?? '0');
    if (was.isZero() && now.isZero()) continue;
    compared += 1;
    if (!was.equals(now)) differences.push({ ledgerId: l.id, name: l.name, closing: was.toFixed(2), nextOpening: now.toFixed(2), delta: now.minus(was).toFixed(2) });
  }
  differences.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));

  const nextOpeningStock = (await cachedStock(ctx).opening(nextStart)).value;
  const stockMatches = new Decimal(nextOpeningStock).equals(closing.closingStock);
  return {
    financialYear: { id: fy.id, label: fy.label, startDate: fy.startDate, endDate: fy.endDate },
    nextFinancialYear: { label: next.label, startDate: next.startDate, endDate: next.endDate },
    matches: differences.length === 0 && stockMatches,
    ledgersCompared: compared,
    differences,
    stock: { closing: closing.closingStock, nextOpening: nextOpeningStock },
  };
}
