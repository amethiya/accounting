import type { YearEndClosingView, YearEndOverview } from '@books/shared';
import { Decimal } from 'decimal.js';

import * as repo from './accounting.repository.js';
import type { AccountingCtx, FinancialYear } from './accounting.types.js';
import { runYearEndChecks, yearResult } from './accounting.year-end.checks.js';
import * as yearRepo from './accounting.year-end.repository.js';
import { suggestAppropriation, transferTargetFor } from './accounting.year-end.target.js';
import { AppError } from '../../common/errors.js';

/**
 * T-2001 D7: "can I close this year, and what will closing do?" in one read. `showProfit` is false for a caller without
 * the profit-figure keys (HANDOFF §5.3): the checklist stays, every profit amount is null.
 */
export async function loadFinancialYear(ctx: AccountingCtx, id: string): Promise<FinancialYear> {
  const fy = await repo.findFinancialYearById(ctx.client, ctx.companyId, id, '');
  if (!fy) throw new AppError('YEAR_END_FY_NOT_FOUND');
  return fy;
}

export function closingView(row: yearRepo.ClosingRow, showProfit: boolean): YearEndClosingView {
  const { entityType: _entityType, financialYearId: _financialYearId, ...rest } = row;
  if (showProfit) return rest;
  return { ...rest, netProfit: null, closingStock: null, appropriation: rest.appropriation.map((l) => ({ ...l, amount: null })) };
}

const kindOf = (net: Decimal): 'profit' | 'loss' | 'nil' => (net.isZero() ? 'nil' : net.isNegative() ? 'loss' : 'profit');

export async function getOverview(ctx: AccountingCtx, financialYearId: string, opts: { showProfit: boolean; practiceControlled: boolean }): Promise<YearEndOverview> {
  const fy = await loadFinancialYear(ctx, financialYearId);
  const settings = await repo.findSettings(ctx.client, ctx.companyId);
  const history = await yearRepo.listClosings(ctx.client, ctx.companyId, fy.id);
  const live = fy.status === 'closed' ? (history.find((c) => c.status === 'closed') ?? null) : null;
  const current = settings?.lockedThrough ?? null;
  const base = {
    financialYear: { id: fy.id, label: fy.label, startDate: fy.startDate, endDate: fy.endDate },
    today: await repo.today(ctx.client),
    status: fy.status,
    practiceControlled: opts.practiceControlled,
    transferDate: fy.endDate,
    lock: { current, afterClose: current !== null && current > fy.endDate ? current : fy.endDate },
    closing: live ? closingView(live, opts.showProfit) : null,
    history: history.map((c) => closingView(c, opts.showProfit)),
  };

  if (live) {
    const net = new Decimal(live.netProfit);
    return {
      ...base,
      entityType: live.entityType,
      canClose: false,
      canReopen: (await yearRepo.findClosedYearEndingFrom(ctx.client, ctx.companyId, fy.endDate))?.endDate === fy.endDate,
      checks: [],
      result: opts.showProfit ? { netProfit: live.netProfit, kind: kindOf(net), closingStock: live.closingStock, source: 'snapshot' } : null,
      target: { mode: transferTargetFor(live.entityType), eligibleLedgers: [], suggestion: closingView(live, opts.showProfit).appropriation },
    };
  }

  const checks = await runYearEndChecks(ctx, fy);
  const result = await yearResult(ctx, fy);
  const { entityType, ...target } = await suggestAppropriation(ctx, result.netProfit);
  return {
    ...base,
    entityType,
    canClose: !checks.some((c) => c.severity === 'blocker'),
    canReopen: false,
    checks,
    result: opts.showProfit
      ? { netProfit: result.netProfit.toFixed(2), kind: kindOf(result.netProfit), closingStock: result.closingStock, source: 'live' }
      : null,
    target: opts.showProfit ? target : { ...target, suggestion: target.suggestion.map((l) => ({ ...l, amount: null })) },
  };
}
