import type { LoanBody, LoanDetail, LoanInterestReport, LoanListQuery, LoanRateBody, LoanRepaymentBody, LoanRepaymentView, LoanSummary, LoanUpdateBody, LoanView, ReasonBody } from '@books/shared';
import { Decimal } from 'decimal.js';

import { emiCoversInterest, emiFor, schedule } from './loans.compute.js';
import * as repo from './loans.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { assertMayPost, assertMayVoid, assertRecordVersion, assertState, auditModule, fieldError, found, lockOn, money, nextCode, requirePermission, undoVoucher, updateRow, voucherLines, insertRow, type ModuleCtx } from '../../common/module-kit.js';
import { addDays, financialYearOf } from '../accounting/accounting.rules.js';
import * as accounting from '../accounting/accounting.service.js';
import * as masters from '../masters/masters.service.js';

/**
 * Loans taken by the business. What is owed is always the amount borrowed less the principal repaid, so the instalments
 * to come are worked out when asked for and never stored. A personal loan follows the same sums but posts nothing.
 */
const MODULE = 'loans';
const RECEIPT_SOURCE = 'loan_receipt';
const REPAYMENT_SOURCE = 'loan_repayment';
accounting.registerVoucherSource(RECEIPT_SOURCE, { ownerModule: MODULE });
accounting.registerVoucherSource(REPAYMENT_SOURCE, { ownerModule: MODULE });

const DUE_WINDOW_DAYS = 30;

const toView = (l: repo.LoanRecord): LoanView => ({
  id: l.id,
  code: l.code,
  name: l.name,
  kind: l.kind,
  status: l.status,
  lender: l.lenderId ? { id: l.lenderId, name: l.lenderName ?? '' } : null,
  principal: l.principal,
  annualRate: l.annualRate,
  emi: l.emi,
  outstanding: l.outstanding,
  paidCount: l.paidCount,
  nextDueDate: l.status === 'active' ? (upcoming(l)[0]?.dueDate ?? null) : null,
  version: l.version,
});
const upcoming = (l: repo.LoanRecord) => schedule({ outstanding: l.outstanding, annualRate: l.annualRate, emi: l.emi, firstDueDate: l.firstDueDate, paid: l.paidCount, changes: l.changes });
const sum = (values: Decimal.Value[]): string => money(values.reduce<Decimal>((s, v) => s.plus(v), new Decimal(0)));

export async function list(ctx: ModuleCtx, query: LoanListQuery) {
  const page = await repo.listLoans(ctx, query);
  return { ...page, data: page.data.map(toView) };
}

export async function get(ctx: ModuleCtx, id: string): Promise<LoanDetail> {
  const loan = found(await repo.findLoan(ctx, id));
  const rows = await repo.listRepayments(ctx, id);
  const rateChanges = await repo.listRateChanges(ctx, id);
  let open = new Decimal(loan.principal);
  const repayments: LoanRepaymentView[] = rows.map((r, i) => {
    open = open.minus(r.principal);
    return {
      id: r.id,
      kind: r.kind,
      number: r.number,
      date: r.date,
      principal: r.principal,
      interest: r.interest,
      charges: r.charges,
      total: sum([r.principal, r.interest, r.charges]),
      outstandingAfter: money(open),
      voucherId: r.voucherId,
      canUndo: i === rows.length - 1 && !rateChanges.some((c) => c.seq > r.seq),
    };
  });
  const next = loan.status === 'active' ? upcoming(loan) : [];
  return {
    ...toView(loan),
    accountNumber: loan.accountNumber,
    months: loan.months,
    startDate: loan.startDate,
    firstDueDate: loan.firstDueDate,
    ledger: loan.ledgerId ? { id: loan.ledgerId, name: loan.ledgerName ?? '' } : null,
    receiptVoucherId: loan.receiptVoucherId,
    notes: loan.notes,
    repayments,
    rateChanges: rateChanges.map(({ seq: _seq, ...c }) => c),
    upcoming: next,
    interestPaid: sum(rows.map((r) => r.interest)),
    interestToCome: sum(next.map((r) => r.interest)),
  };
}

async function ownLedger(ctx: ModuleCtx, body: LoanBody): Promise<string | null> {
  if (body.kind === 'personal') return null;
  if (body.ledgerId) return (await masters.getLedger(ctx.client, ctx.companyId, body.ledgerId)).id;
  const groups = await masters.listSystemGroupIds(ctx.client, ctx.companyId);
  const key = body.secured ? 'secured_loans' : 'unsecured_loans';
  const groupId = groups[key];
  if (!groupId) throw new AppError('MASTERS_SYSTEM_GROUP_MISSING', { name: key });
  return (await masters.createLedger(ctx.client, ctx.companyId, { name: body.name, groupId }, ctx.actor)).id;
}

export async function create(ctx: ModuleCtx, body: LoanBody): Promise<LoanDetail> {
  if (body.lenderId) await masters.getParty(ctx.client, ctx.companyId, body.lenderId);
  const emi = body.emi ?? money(emiFor(body.principal, body.annualRate, body.months));
  if (!emiCoversInterest(emi, body.principal, body.annualRate)) throw fieldError('emi', 'TOO_SMALL');
  if (body.receivedInLedgerId) {
    requirePermission(ctx, 'loans.approve');
    await assertMayPost(ctx);
  }
  const ledgerId = await ownLedger(ctx, body);
  const code = await nextCode(ctx, 'LN');
  const id = await insertRow(ctx, 'loans', {
    code,
    name: body.name,
    kind: body.kind,
    lender_id: body.lenderId,
    account_number: body.accountNumber,
    principal: body.principal,
    annual_rate: body.annualRate,
    months: body.months,
    emi,
    start_date: body.startDate,
    first_due_date: body.firstDueDate,
    ledger_id: ledgerId,
    notes: body.notes,
    created_by: ctx.actor.userId,
    updated_by: ctx.actor.userId,
  });
  if (body.receivedInLedgerId && ledgerId) {
    const voucher = await accounting.postVoucher(ctx, {
      type: 'receipt',
      date: body.startDate,
      narration: `Loan received: ${code} ${body.name}`,
      lines: voucherLines([
        { ledgerId: body.receivedInLedgerId, amount: body.principal },
        { ledgerId, amount: new Decimal(body.principal).neg() },
      ]),
      source: { module: MODULE, type: RECEIPT_SOURCE, id },
    });
    await updateRow(ctx, 'loans', id, { receipt_voucher_id: voucher.id });
  }
  await auditModule(ctx, AUDIT_ACTIONS.LOAN_SAVED, 'loan', id, { code, name: body.name, amount: money(body.principal) });
  return get(ctx, id);
}

export async function update(ctx: ModuleCtx, id: string, body: LoanUpdateBody): Promise<LoanDetail> {
  const loan = found(await repo.findLoan(ctx, id));
  assertRecordVersion(loan.version, body.version);
  if (body.lenderId) await masters.getParty(ctx.client, ctx.companyId, body.lenderId);
  await updateRow(ctx, 'loans', id, { name: body.name, lender_id: body.lenderId, account_number: body.accountNumber, notes: body.notes, updated_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.LOAN_SAVED, 'loan', id, { code: loan.code, name: body.name });
  return get(ctx, id);
}

/** The loan as it stands, held against a second change until this one is done. */
async function openLoan(ctx: ModuleCtx, id: string, version: number): Promise<repo.LoanRecord> {
  await lockOn(ctx, `loan:${id}`);
  const loan = found(await repo.findLoan(ctx, id));
  assertRecordVersion(loan.version, version);
  assertState(loan.status === 'active');
  return loan;
}

export async function repay(ctx: ModuleCtx, id: string, body: LoanRepaymentBody): Promise<LoanDetail> {
  const loan = await openLoan(ctx, id, body.version);
  const posts = loan.kind === 'business';
  if (posts) await assertMayPost(ctx);
  if (posts && !body.paidFromLedgerId) throw fieldError('paidFromLedgerId', 'REQUIRED');
  if (new Decimal(body.principal).gt(loan.outstanding)) throw new AppError('LOAN_PAYMENT_TOO_LARGE', { outstanding: loan.outstanding });
  const last = await repo.lastRepaymentDate(ctx, id);
  if (body.date < (last ?? loan.startDate)) throw fieldError('date', 'DATE_RANGE_INVALID');

  const left = new Decimal(loan.outstanding).minus(body.principal);
  const isEmi = body.kind === 'emi';
  const remainingMonths = Math.max(1, loan.months - loan.paidCount);
  const emi = !isEmi && body.afterPrepayment === 'smaller' && left.gt(0) ? money(emiFor(left, loan.annualRate, remainingMonths)) : loan.emi;
  const repaymentId = await insertRow(ctx, 'loan_repayments', {
    loan_id: id,
    kind: body.kind,
    number: isEmi ? loan.paidCount + 1 : null,
    paid_on: body.date,
    principal: body.principal,
    interest: body.interest,
    charges: body.charges,
    emi_before: loan.emi,
    created_by: ctx.actor.userId,
  });
  if (posts && loan.ledgerId && body.paidFromLedgerId) {
    const ledgers = await accounting.resolveLedgerDefaults(ctx, ['loan_interest', 'loan_charges']);
    const voucher = await accounting.postVoucher(ctx, {
      type: 'payment',
      date: body.date,
      narration: isEmi ? `Loan instalment ${loan.paidCount + 1}: ${loan.code} ${loan.name}` : `Early loan payment: ${loan.code} ${loan.name}`,
      lines: voucherLines([
        { ledgerId: loan.ledgerId, amount: body.principal },
        { ledgerId: ledgers.loan_interest.id, amount: body.interest },
        { ledgerId: ledgers.loan_charges.id, amount: body.charges },
        { ledgerId: body.paidFromLedgerId, amount: new Decimal(sum([body.principal, body.interest, body.charges])).neg() },
      ]),
      source: { module: MODULE, type: REPAYMENT_SOURCE, id: repaymentId },
    });
    await updateRow(ctx, 'loan_repayments', repaymentId, { voucher_id: voucher.id });
  }
  await updateRow(ctx, 'loans', id, { emi, status: left.isZero() ? 'closed' : 'active', updated_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.LOAN_REPAID, 'loan', id, { code: loan.code, date: body.date, principal: money(body.principal), interest: money(body.interest) });
  return get(ctx, id);
}

export async function undoRepayment(ctx: ModuleCtx, id: string, repaymentId: string, body: ReasonBody): Promise<LoanDetail> {
  await lockOn(ctx, `loan:${id}`);
  const detail = await get(ctx, id);
  assertRecordVersion(detail.version, body.version);
  const row = found(detail.repayments.find((r) => r.id === repaymentId));
  if (!row.canUndo) throw new AppError('LOAN_REPAYMENT_NOT_LATEST');
  if (row.voucherId) {
    await assertMayVoid(ctx);
    await undoVoucher(ctx, MODULE, row.voucherId, body.reason);
  }
  const emi = await repo.voidRepayment(ctx, repaymentId, body.reason);
  await updateRow(ctx, 'loans', id, { emi, status: 'active', updated_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.LOAN_REPAYMENT_UNDONE, 'loan', id, { code: detail.code, date: row.date, amount: row.total, reason: body.reason });
  return get(ctx, id);
}

export async function changeRate(ctx: ModuleCtx, id: string, body: LoanRateBody): Promise<LoanDetail> {
  const loan = await openLoan(ctx, id, body.version);
  // The new instalment is worked out on what will still be owed when the new rate starts.
  const before = upcoming(loan).filter((r) => r.dueDate < body.effectiveOn);
  const owed = before.at(-1)?.closing ?? loan.outstanding;
  const emi = body.emi ?? money(emiFor(owed, body.annualRate, Math.max(1, loan.months - loan.paidCount - before.length)));
  if (!emiCoversInterest(emi, owed, body.annualRate)) throw fieldError('emi', 'TOO_SMALL');
  await insertRow(ctx, 'loan_rate_changes', { loan_id: id, effective_on: body.effectiveOn, old_rate: loan.annualRate, new_rate: body.annualRate, old_emi: loan.emi, new_emi: emi, created_by: ctx.actor.userId });
  await updateRow(ctx, 'loans', id, { annual_rate: body.annualRate, emi, updated_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.LOAN_RATE_CHANGED, 'loan', id, { code: loan.code, from: loan.annualRate, to: body.annualRate });
  return get(ctx, id);
}

export async function summary(ctx: ModuleCtx): Promise<LoanSummary> {
  const { today } = await accounting.resolveReadDate(ctx, undefined);
  const until = addDays(today, DUE_WINDOW_DAYS);
  const loans = await repo.listActive(ctx);
  const due = loans
    .flatMap((l) => upcoming(l).filter((r) => r.dueDate <= until).map((r) => ({ loanId: l.id, code: l.code, name: l.name, dueDate: r.dueDate, amount: r.amount, interest: r.interest, principal: r.principal, overdue: r.dueDate < today })))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.code.localeCompare(b.code));
  return { activeCount: loans.length, outstanding: sum(loans.map((l) => l.outstanding)), dueIn30Days: sum(due.map((d) => d.amount)), overdueCount: due.filter((d) => d.overdue).length, upcoming: due };
}

export async function interestReport(ctx: ModuleCtx, fyStart: string | undefined): Promise<LoanInterestReport> {
  const { date: today } = await accounting.resolveReadDate(ctx, undefined);
  const fy = financialYearOf(fyStart ?? today, await accounting.getFyStartMonth(ctx));
  const rows = await repo.yearFigures(ctx, fy.startDate, fy.endDate);
  return { fyStart: fy.startDate, fyEnd: fy.endDate, rows, totalInterest: sum(rows.map((r) => r.interestPaid)) };
}

/** Instalments of active business loans due up to `until`, overdue ones included. A personal loan is not the business's money. */
export async function instalmentsDue(ctx: Pick<ModuleCtx, 'client' | 'companyId'>, until: string): Promise<Array<{ loanId: string; name: string; dueDate: string; amount: string }>> {
  return (await repo.listActive(ctx))
    .filter((l) => l.kind === 'business')
    .flatMap((l) => upcoming(l).filter((i) => i.dueDate <= until).map((i) => ({ loanId: l.id, name: l.name, dueDate: i.dueDate, amount: i.amount })));
}
