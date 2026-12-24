import type { YearEndCheck, YearEndCheckCode, YearEndCheckSeverity } from '@books/shared';
import { Decimal } from 'decimal.js';

import { peekLedgerDefaults } from './accounting.ledger-defaults.js';
import * as reports from './accounting.reports.service.js';
import * as repo from './accounting.repository.js';
import type { AccountingCtx, FinancialYear } from './accounting.types.js';
import * as yearRepo from './accounting.year-end.repository.js';
import { listCapitalLedgers, transferTargetFor } from './accounting.year-end.target.js';
import * as mastersService from '../masters/masters.service.js';
import { getReviewHeads } from '../review/review.service.js';

/**
 * T-2001 D5: the pre-close check registry. Each module registers one provider that counts what it still has open in a
 * year (T-2003); accounting never reads another module's tables (HANDOFF §3.1). Severity is one field per check
 * (Q-YE-03 A), so what blocks a close is cheap to change.
 */
export interface YearEndCheckProvider {
  key: string;
  module: string;
  run: (ctx: AccountingCtx, fy: FinancialYear) => Promise<YearEndCheck[]>;
}

const providers = new Map<string, YearEndCheckProvider>();

export function registerYearEndCheck(provider: YearEndCheckProvider): void {
  if (providers.has(provider.key)) throw new Error(`Year-end check "${provider.key}" is registered twice.`);
  providers.set(provider.key, provider);
}

const SEVERITY_ORDER: Record<YearEndCheckSeverity, number> = { blocker: 0, warning: 1, info: 2 };

/**
 * Runs every provider, blockers first. A provider that throws becomes one `check_failed` warning naming its module; the
 * savepoint keeps its failed statement from poisoning the caller's transaction.
 */
export async function runYearEndChecks(ctx: AccountingCtx, fy: FinancialYear): Promise<YearEndCheck[]> {
  const out: YearEndCheck[] = [];
  for (const p of providers.values()) {
    await ctx.client.query('SAVEPOINT year_end_check');
    try {
      out.push(...(await p.run(ctx, fy)));
    } catch (err) {
      await ctx.client.query('ROLLBACK TO SAVEPOINT year_end_check');
      console.error(`Year-end check "${p.key}" failed.`, err);
      out.push({ code: 'check_failed', severity: 'warning', module: p.module, count: 1, amount: null, link: null });
    }
    await ctx.client.query('RELEASE SAVEPOINT year_end_check');
  }
  return out.map((c, i) => ({ c, i })).sort((a, b) => SEVERITY_ORDER[a.c.severity] - SEVERITY_ORDER[b.c.severity] || a.i - b.i).map((x) => x.c);
}

/** Splits document ids into those waiting for review and plain drafts (a returned document is back with its maker). */
export async function reviewSplit(ctx: AccountingCtx, documentType: string, ids: string[]): Promise<{ inReview: number; draft: number }> {
  const heads = await getReviewHeads(ctx.client, ctx.companyId, documentType, ids);
  const inReview = ids.filter((id) => ['submitted', 'approved'].includes(heads.get(id)?.state ?? '')).length;
  return { inReview, draft: ids.length - inReview };
}

/** One document type of a module: its drafts dated in the year, and the web list that shows them. */
export interface UnpostedDocuments {
  documentType: string;
  route: string;
  ids: string[];
}

/**
 * T-2003 D2: a document dated in the year that is not posted can never be posted once the year closes, so it blocks. One
 * check per module; the link opens the first list that still has something, and moves on as each list is cleared.
 */
export async function unpostedCheck(
  ctx: AccountingCtx,
  fy: FinancialYear,
  input: { code: YearEndCheckCode; module: string; documents: UnpostedDocuments[] },
): Promise<YearEndCheck[]> {
  const open = input.documents.filter((d) => d.ids.length > 0);
  if (open.length === 0) return [];
  const detail = { inReview: 0, draft: 0 };
  for (const d of open) {
    const split = await reviewSplit(ctx, d.documentType, d.ids);
    detail.inReview += split.inReview;
    detail.draft += split.draft;
  }
  return [
    {
      code: input.code,
      severity: 'blocker',
      module: input.module,
      count: detail.inReview + detail.draft,
      amount: null,
      detail,
      link: { to: 'module_list', params: { route: open[0]!.route, status: 'draft', from: fy.startDate, to: fy.endDate } },
    },
  ];
}

// -------------------------------------------------------- the year's result

export interface YearResult {
  netProfit: Decimal;
  closingStock: string;
  costMissingCount: number;
}

/** The P&L report's own net result and closing stock for the full year: the figures the close transfers. */
export async function yearResult(ctx: AccountingCtx, fy: Pick<FinancialYear, 'startDate' | 'endDate'>): Promise<YearResult> {
  const pnl = await reports.profitAndLoss(ctx, { dateFrom: fy.startDate, dateTo: fy.endDate, columns: 'total', showZero: false });
  return { netProfit: new Decimal(pnl.netProfit[0] ?? '0'), closingStock: pnl.stock.closing[0] ?? '0.00', costMissingCount: pnl.stock.costMissingCount };
}

// ---------------------------------------------------- accounting's own checks (D6)

async function accountingChecks(ctx: AccountingCtx, fy: FinancialYear): Promise<YearEndCheck[]> {
  const checks: YearEndCheck[] = [];
  const add = (c: Pick<YearEndCheck, 'code' | 'severity'> & Partial<YearEndCheck>): void => {
    checks.push({ module: 'accounting', count: 1, amount: null, link: null, ...c });
  };
  const range = { from: fy.startDate, to: fy.endDate };

  const years = await repo.listFinancialYears(ctx.client, ctx.companyId, await repo.getFyStartMonth(ctx.client, ctx.companyId));
  const earlier = years.filter((y) => y.startDate < fy.startDate && y.status === 'open');
  if (earlier.length > 0) add({ code: 'earlier_year_open', severity: 'blocker', count: earlier.length, link: { to: 'year_end', params: { fyId: earlier[0]!.id, label: earlier[0]!.label } } });

  if ((await repo.today(ctx.client)) <= fy.endDate) add({ code: 'year_not_ended', severity: 'blocker', link: null });

  const mode = transferTargetFor(await yearRepo.getEntityType(ctx.client, ctx.companyId));
  if (mode === null) add({ code: 'entity_type_missing', severity: 'blocker', link: { to: 'company_profile', params: {} } });
  if ((mode === 'capital_single' || mode === 'capital_split') && (await listCapitalLedgers(ctx)).length === 0) {
    add({ code: 'transfer_target_missing', severity: 'blocker', link: { to: 'module_list', params: { route: '/masters/ledgers' } } });
  }

  const drafts = await yearRepo.listManualDraftIds(ctx.client, ctx.companyId, fy.startDate, fy.endDate);
  if (drafts.length > 0) {
    add({
      code: 'vouchers_draft', severity: 'blocker', count: drafts.length, detail: await reviewSplit(ctx, 'manual_voucher', drafts),
      link: { to: 'vouchers', params: { status: 'draft', ...range } },
    });
  }

  // Suspense: every ledger under the group that still carries a balance at the year end.
  const [groups, keys, ledgers] = await Promise.all([
    mastersService.listReportGroups(ctx.client, ctx.companyId),
    mastersService.listSystemGroupIds(ctx.client, ctx.companyId),
    mastersService.listReportLedgers(ctx.client, ctx.companyId),
  ]);
  const suspenseLedgers = keys.suspense ? ledgers.filter((l) => reports.groupInSubtree(groups, l.groupId, keys.suspense!)) : [];
  const balances = await reports.ledgerBalancesAsOf(ctx, suspenseLedgers.map((l) => l.id), fy.endDate);
  const open = [...balances].map(([id, b]) => ({ id, balance: new Decimal(b) })).filter((b) => !b.balance.isZero());
  if (open.length > 0) {
    add({
      code: 'suspense_balance', severity: 'warning', count: open.length,
      amount: open.reduce((s, b) => s.plus(b.balance.abs()), new Decimal(0)).toFixed(2),
      link: { to: 'ledger', params: { ledgerId: open[0]!.id, ...range } },
    });
  }

  const tb = await reports.trialBalance(ctx, { dateFrom: fy.startDate, dateTo: fy.endDate, view: 'group', showZero: false });
  if (tb.synthetic.openingDifference) {
    add({ code: 'opening_difference', severity: 'warning', amount: tb.synthetic.openingDifference.amount, link: { to: 'trial_balance', params: range } });
  }

  const result = await yearResult(ctx, fy);
  if (result.costMissingCount > 0) {
    add({ code: 'stock_cost_missing', severity: 'warning', count: result.costMissingCount, link: { to: 'stock_valuation', params: { asOf: fy.endDate } } });
  }

  // The close transfers the P&L's net result. Anything already moved through the appropriation ledger by hand would be shared out twice.
  const { pnl_appropriation: appropriation } = await peekLedgerDefaults(ctx, ['pnl_appropriation']);
  if (appropriation) {
    const moved = await yearRepo.otherMovementOn(ctx.client, ctx.companyId, appropriation.id, fy.startDate, fy.endDate);
    if (moved.count > 0) {
      add({ code: 'appropriation_used', severity: 'warning', count: moved.count, link: { to: 'ledger', params: { ledgerId: appropriation.id, ...range } } });
    }
  }

  if (result.netProfit.isZero()) add({ code: 'nil_result', severity: 'info' });
  if (!(await yearRepo.hasPostedInRange(ctx.client, ctx.companyId, fy.startDate, fy.endDate))) add({ code: 'no_vouchers', severity: 'info', count: 0 });
  return checks;
}

registerYearEndCheck({ key: 'accounting', module: 'accounting', run: accountingChecks });
