import { YEAR_END_REASON_MAX, YEAR_END_REASON_MIN, type CloseYearBody } from '@books/shared';
import type { Decimal } from 'decimal.js';
import { randomUUID } from 'node:crypto';

import { withAccountingErrors } from './accounting.errors.js';
import { resolveLedgerDefaults } from './accounting.ledger-defaults.js';
import * as repo from './accounting.repository.js';
import { addDays, financialYearOf } from './accounting.rules.js';
import * as service from './accounting.service.js';
import { YEAR_END_SOURCE_MODULE, YEAR_END_SOURCE_TYPE } from './accounting.sources.js';
import type { AccountingCtx, FinancialYear, VoucherDetail, VoucherLineInput } from './accounting.types.js';
import { runYearEndChecks, yearResult } from './accounting.year-end.checks.js';
import * as yearRepo from './accounting.year-end.repository.js';
import { loadFinancialYear } from './accounting.year-end.service.js';
import { buildSnapshot, snapshotHash } from './accounting.year-end.snapshot.js';
import { equalShares, splitAmount, transferTargetFor, validateShares, type ShareInput } from './accounting.year-end.target.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';

/**
 * T-2002: close and reopen a financial year. Everything runs in the caller's one transaction, so a failure at any step
 * leaves nothing behind.
 *
 * Lock order: the year row first, then the settings row. Voucher writes take them in the same order (`ensureFinancialYearRow`
 * reads the year FOR KEY SHARE, the voucher guard reads the settings FOR SHARE), so a write in flight finishes before the
 * close reads the books, and a later one waits and then sees the closed year.
 */
async function lockForChange(ctx: AccountingCtx, financialYearId: string, expected: 'open' | 'closed'): Promise<{ fy: FinancialYear; lockedThrough: string | null }> {
  const status = await yearRepo.lockFinancialYear(ctx.client, ctx.companyId, financialYearId);
  if (status === null) throw new AppError('YEAR_END_FY_NOT_FOUND');
  if (status !== expected) throw new AppError(expected === 'open' ? 'YEAR_END_ALREADY_CLOSED' : 'YEAR_END_NOT_CLOSED');
  const settings = await repo.findSettings(ctx.client, ctx.companyId, true);
  if (!settings) throw new Error('accounting_settings row missing: company was not provisioned.');
  return { fy: await loadFinancialYear(ctx, financialYearId), lockedThrough: settings.lockedThrough };
}

async function auditYear(ctx: AccountingCtx, action: string, fy: FinancialYear, summary: Record<string, unknown>): Promise<void> {
  await recordOn(
    ctx.client,
    { action, scopeType: 'company', scopeId: ctx.companyId, companyId: ctx.companyId, entityType: 'financial_year', entityId: fy.id, summary: { fy: fy.label, ...summary } },
    { userId: ctx.actor.userId, ip: ctx.actor.ip, requestId: ctx.actor.requestId },
  );
}

/**
 * D3 (Q-YE-01 A): profit P is Dr appropriation P, Cr the targets; a loss is the other way round. Nothing to post for a nil
 * result. No company language setting exists yet, so the narration is English, like every other system narration.
 */
async function postTransfer(
  ctx: AccountingCtx,
  fy: FinancialYear,
  closingId: string,
  netProfit: Decimal,
  targets: (ShareInput & { amount: Decimal })[],
  toCapital: boolean,
): Promise<VoucherDetail | null> {
  if (netProfit.isZero()) return null;
  const { pnl_appropriation: appropriation } = await resolveLedgerDefaults(ctx, ['pnl_appropriation']);
  const total = netProfit.abs().toFixed(2);
  const profit = netProfit.isPositive();
  const side = (ledgerId: string, amount: string, debit: boolean): VoucherLineInput => ({ ledgerId, debit: debit ? amount : '0.00', credit: debit ? '0.00' : amount });
  const targetLines = targets.filter((t) => !t.amount.isZero()).map((t) => side(t.ledgerId, t.amount.toFixed(2), !profit));
  const appropriationLine = side(appropriation.id, total, profit);
  return service.postVoucher(
    ctx,
    {
      type: 'journal',
      date: fy.endDate,
      narration: `Net ${profit ? 'profit' : 'loss'} for FY ${fy.label} transferred to ${toCapital ? 'capital' : 'reserves'}`,
      lines: profit ? [appropriationLine, ...targetLines] : [...targetLines, appropriationLine],
      source: { module: YEAR_END_SOURCE_MODULE, type: YEAR_END_SOURCE_TYPE, id: closingId },
    },
    { approvedBy: ctx.actor.userId },
  );
}

export async function closeYear(ctx: AccountingCtx, financialYearId: string, body: CloseYearBody): Promise<void> {
  const { fy, lockedThrough } = await lockForChange(ctx, financialYearId, 'open');
  if (lockedThrough !== body.expectedLockedThrough) throw new AppError('ACCOUNTING_LOCK_CHANGED', lockedThrough ? { current: lockedThrough } : undefined);

  // 1-2: the checklist as it stands now, not as the caller last saw it.
  const checks = await runYearEndChecks(ctx, fy);
  const codesOf = (severity: string): string[] => [...new Set(checks.filter((c) => c.severity === severity).map((c) => c.code))];
  const blockers = codesOf('blocker');
  if (blockers.length > 0) throw new AppError('YEAR_END_BLOCKED', { codes: blockers.join(', ') });
  const ticked = new Set(body.acknowledgeWarnings);
  const unticked = codesOf('warning').filter((c) => !ticked.has(c));
  if (unticked.length > 0) throw new AppError('YEAR_END_WARNINGS_NOT_ACKNOWLEDGED', { codes: unticked.join(', ') });

  const entityType = await yearRepo.getEntityType(ctx.client, ctx.companyId);
  const mode = transferTargetFor(entityType);
  if (entityType === null || mode === null) throw new AppError('YEAR_END_BLOCKED', { codes: 'entity_type_missing' });

  const { netProfit, closingStock } = await yearResult(ctx, fy);
  let shares: ShareInput[];
  if (mode === 'reserves') {
    // The surplus ledger is created on the first close that needs it, not for a nil year.
    shares = netProfit.isZero() ? [] : equalShares([(await resolveLedgerDefaults(ctx, ['pnl_surplus'])).pnl_surplus]);
  } else {
    shares = await validateShares(ctx, mode, body.appropriation ?? []);
  }
  const targets = splitAmount(netProfit.abs(), shares);

  await withAccountingErrors(async () => {
    // 3: the journal is dated the last day of the year, so an existing lock steps back one day inside this transaction only.
    if (lockedThrough !== null && lockedThrough >= fy.endDate) {
      await repo.updateLockedThrough(ctx.client, ctx.companyId, addDays(fy.endDate, -1), ctx.actor.userId);
    }
    // 4-5
    const closingId = randomUUID();
    const voucher = await postTransfer(ctx, fy, closingId, netProfit, targets, mode !== 'reserves');
    const snapshot = await buildSnapshot(ctx, fy.endDate, { netProfit, closingStock });
    const lockAfterClose = lockedThrough !== null && lockedThrough > fy.endDate ? lockedThrough : fy.endDate;
    await yearRepo.insertClosing(ctx.client, {
      id: closingId,
      companyId: ctx.companyId,
      financialYearId: fy.id,
      entityType,
      netProfit: netProfit.toFixed(2),
      closingStock,
      transferVoucherId: voucher?.id ?? null,
      appropriation: targets.map((t) => ({ ...t, amount: t.amount.toFixed(2) })),
      acknowledgedWarnings: checks.filter((c) => c.severity === 'warning').map((c) => ({ code: c.code, count: c.count, amount: c.amount })),
      snapshot,
      snapshotHash: snapshotHash(snapshot),
      lockBeforeClose: lockedThrough,
      lockAfterClose,
      note: body.note || null,
      closedBy: ctx.actor.userId,
    });
    // 6-8
    await repo.updateLockedThrough(ctx.client, ctx.companyId, lockAfterClose, ctx.actor.userId);
    await yearRepo.setFinancialYearStatus(ctx.client, ctx.companyId, fy.id, 'closed');
    const startMonth = await repo.getFyStartMonth(ctx.client, ctx.companyId);
    await repo.ensureFinancialYearRow(ctx.client, ctx.companyId, financialYearOf(addDays(fy.endDate, 1), startMonth));
    // 9
    await auditYear(ctx, AUDIT_ACTIONS.ACCOUNTING_YEAR_CLOSED, fy, {
      netProfit: netProfit.toFixed(2),
      transferVoucherNumber: voucher?.number ?? null,
      lockFrom: lockedThrough,
      lockTo: lockAfterClose,
      acknowledged: codesOf('warning'),
    });
  });
}

/** D4 (Q-YE-04 A): only the latest closed year, only with a reason; undoes the journal, the lock and the status together. */
export async function reopenYear(ctx: AccountingCtx, financialYearId: string, reasonInput: string): Promise<void> {
  const reason = reasonInput.trim();
  if (reason.length < YEAR_END_REASON_MIN || reason.length > YEAR_END_REASON_MAX) {
    throw new AppError('YEAR_END_REASON_REQUIRED', { min: YEAR_END_REASON_MIN, max: YEAR_END_REASON_MAX });
  }
  const { fy, lockedThrough } = await lockForChange(ctx, financialYearId, 'closed');
  const latest = await yearRepo.findClosedYearEndingFrom(ctx.client, ctx.companyId, fy.endDate);
  if (latest && latest.endDate > fy.endDate) throw new AppError('YEAR_END_LATER_YEAR_CLOSED', { label: latest.label });
  const closing = (await yearRepo.listClosings(ctx.client, ctx.companyId, fy.id)).find((c) => c.status === 'closed');
  if (!closing) throw new AppError('YEAR_END_NOT_CLOSED');

  await withAccountingErrors(async () => {
    await yearRepo.setFinancialYearStatus(ctx.client, ctx.companyId, fy.id, 'open');
    const dayBefore = addDays(fy.endDate, -1);
    const lockTo = closing.lockBeforeClose !== null && closing.lockBeforeClose > dayBefore ? dayBefore : closing.lockBeforeClose;
    await repo.updateLockedThrough(ctx.client, ctx.companyId, lockTo, ctx.actor.userId);
    let voided: VoucherDetail | null = null;
    if (closing.transferVoucherId) {
      const voucher = await service.getVoucher(ctx, closing.transferVoucherId);
      voided = await service.voidVoucher(ctx, voucher.id, {
        expectedVersion: voucher.version,
        reason: `Year reopened: ${reason}`,
        viaSourceModule: YEAR_END_SOURCE_MODULE,
      });
    }
    await yearRepo.markClosingReopened(ctx.client, ctx.companyId, closing.id, ctx.actor.userId, reason);
    await auditYear(ctx, AUDIT_ACTIONS.ACCOUNTING_YEAR_REOPENED, fy, { reason, voidedVoucherNumber: voided?.number ?? null, lockFrom: lockedThrough, lockTo });
  });
}
