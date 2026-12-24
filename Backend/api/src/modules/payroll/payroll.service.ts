import {
  PAYROLL_DUES,
  type EmployeeBody,
  type EmployeeDetail,
  type EmployeeListQuery,
  type EmployeePayBody,
  type EmployeeUpdateBody,
  type EmployeeView,
  type PayrollDue,
  type PayrollPaymentBody,
  type PayrollReport,
  type PayrollReportQuery,
  type PayrollRunDetail,
  type PayrollRunView,
  type PayrollSettingsBody,
  type PayrollSettingsView,
  type PayslipDetail,
  type PayslipUpdateBody,
  type PayslipView,
  type ReasonBody,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import { esiPeriodStart, monthBounds, payslip, pfAdminCharge } from './payroll.compute.js';
import * as repo from './payroll.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { assertMayPost, assertMayVoid, assertRecordVersion, assertState, auditModule, fieldError, found, insertRow, lockOn, money, nextCode, undoVoucher, uniqueName, updateRow, voucherLines, type ModuleCtx } from '../../common/module-kit.js';
import * as accounting from '../accounting/accounting.service.js';

/**
 * Monthly pay. A run is worked out from each person's pay, days and the legal rates in force; it can be corrected
 * freely until approved. Approving posts one entry for the month; paying out salaries, PF, ESI and tax posts one each.
 */
const MODULE = 'payroll';
const RUN_SOURCE = 'payroll_run';
const PAYMENT_SOURCE = 'payroll_payment';
accounting.registerVoucherSource(RUN_SOURCE, { ownerModule: MODULE });
accounting.registerVoucherSource(PAYMENT_SOURCE, { ownerModule: MODULE });

const sum = (values: Decimal.Value[]): string => money(values.reduce<Decimal>((s, v) => s.plus(v), new Decimal(0)));
const today = async (ctx: ModuleCtx): Promise<string> => (await accounting.resolveReadDate(ctx, undefined)).today;
const changedBy = (ctx: ModuleCtx) => ({ updated_by: ctx.actor.userId });

// ------------------------------------------------------------------ settings

export async function getSettings(ctx: ModuleCtx): Promise<PayrollSettingsView> {
  const { id: _id, ...settings } = await repo.settings(ctx);
  return { ...settings, rates: await repo.listRates(ctx) };
}
export async function saveSettings(ctx: ModuleCtx, body: PayrollSettingsBody): Promise<PayrollSettingsView> {
  const current = await repo.settings(ctx);
  assertRecordVersion(current.version, body.version);
  await updateRow(ctx, 'payroll_settings', current.id, { wage_rule: body.wageRule, pf_number: body.pfNumber, esi_number: body.esiNumber, ...changedBy(ctx) });
  await auditModule(ctx, AUDIT_ACTIONS.PAYROLL_SETTINGS_SAVED, 'payroll_settings', current.id, { wageRule: body.wageRule });
  return getSettings(ctx);
}

// ------------------------------------------------------------------ employees

const employeeView = (e: repo.EmployeeRecord): EmployeeView => ({
  id: e.id,
  code: e.code,
  name: e.name,
  designation: e.designation,
  department: e.department,
  joinedOn: e.joinedOn,
  leftOn: e.leftOn,
  monthlyPay: e.monthlyPay,
  version: e.version,
});
const employeeColumns = (b: EmployeeBody) => ({
  name: b.name,
  designation: b.designation,
  department: b.department,
  phone: b.phone,
  email: b.email,
  joined_on: b.joinedOn,
  left_on: b.leftOn,
  pan: b.pan,
  uan: b.uan,
  esi_number: b.esiNumber,
  bank_account: b.bankAccount,
  ifsc: b.ifsc,
  pf_on: b.pfOn,
  pf_full_pay: b.pfFullPay,
  pension_on: b.pensionOn,
  esi_on: b.esiOn,
  professional_tax: b.professionalTax,
  income_tax: b.incomeTax,
});

export async function listEmployees(ctx: ModuleCtx, query: EmployeeListQuery) {
  const page = await repo.listEmployees(ctx, query, await today(ctx));
  return { ...page, data: page.data.map(employeeView) };
}
export async function getEmployee(ctx: ModuleCtx, id: string): Promise<EmployeeDetail> {
  const e = found(await repo.findEmployee(ctx, id, await today(ctx)));
  return { ...e, pay: (await repo.listPay(ctx, id)).map(({ employeeId: _e, ...p }) => p), slips: await repo.employeeSlips(ctx, id) };
}
/** Catches a mistyped year, and the same person added twice. Someone who left may be added again when they come back. */
async function checkEmployee(ctx: ModuleCtx, body: EmployeeBody, id: string | null): Promise<void> {
  const now = await today(ctx);
  const latest = `${Number(now.slice(0, 4)) + 1}${now.slice(4)}`;
  if (body.joinedOn < EARLIEST_JOINING || body.joinedOn > latest) throw fieldError('joinedOn', 'DATE_OUT_OF_RANGE');
  if (body.leftOn && body.leftOn > latest) throw fieldError('leftOn', 'DATE_OUT_OF_RANGE');
  if (body.pan && !body.leftOn && (await repo.panInUse(ctx, body.pan, id))) throw fieldError('pan', 'ALREADY_EXISTS');
}
const EARLIEST_JOINING = '1950-01-01';

export async function createEmployee(ctx: ModuleCtx, body: EmployeeBody): Promise<EmployeeDetail> {
  await checkEmployee(ctx, body, null);
  const code = body.code ?? (await nextCode(ctx, 'EMP'));
  const id = await uniqueName(code, () => insertRow(ctx, 'employees', { code, ...employeeColumns(body), created_by: ctx.actor.userId, ...changedBy(ctx) }));
  await auditModule(ctx, AUDIT_ACTIONS.EMPLOYEE_SAVED, 'employee', id, { code, name: body.name });
  return getEmployee(ctx, id);
}
export async function updateEmployee(ctx: ModuleCtx, id: string, body: EmployeeUpdateBody): Promise<EmployeeDetail> {
  const current = found(await repo.findEmployee(ctx, id, await today(ctx)));
  assertRecordVersion(current.version, body.version);
  await checkEmployee(ctx, body, id);
  const code = body.code ?? current.code;
  await uniqueName(code, () => updateRow(ctx, 'employees', id, { code, ...employeeColumns(body), ...changedBy(ctx) }));
  await auditModule(ctx, AUDIT_ACTIONS.EMPLOYEE_SAVED, 'employee', id, { code, name: body.name });
  return getEmployee(ctx, id);
}
/** New pay from a date. A month already approved keeps the pay it was approved with, so the date must come after it. */
export async function setPay(ctx: ModuleCtx, id: string, body: EmployeePayBody): Promise<EmployeeDetail> {
  const employee = found(await repo.findEmployee(ctx, id, await today(ctx)));
  const closed = await repo.lastApprovedMonth(ctx, id);
  if (closed && body.effectiveFrom <= monthBounds(closed).end) throw new AppError('PAYROLL_MONTH_CLOSED', { month: closed });
  await repo.savePay(ctx, id, body, ctx.actor.userId);
  await auditModule(ctx, AUDIT_ACTIONS.EMPLOYEE_PAY_CHANGED, 'employee', id, { code: employee.code, name: employee.name, effectiveFrom: body.effectiveFrom });
  return getEmployee(ctx, id);
}

// ------------------------------------------------------------------ runs

const dueAmounts = (r: repo.RunRecord): Record<PayrollDue, string> => ({ salary: r.net, pf: r.pf, esi: r.esi, professional_tax: r.professionalTax, income_tax: r.incomeTax });
const runView = (r: repo.RunRecord): PayrollRunView => ({
  id: r.id,
  month: r.month,
  status: r.status,
  people: r.people,
  gross: r.gross,
  net: r.net,
  cost: sum([r.gross, r.employerShare]),
  unpaid: r.status === 'approved' ? money(new Decimal(sum(Object.values(dueAmounts(r)))).minus(r.paid)) : '0.00',
  version: r.version,
});
const slipView = (s: repo.SlipRecord): PayslipView => ({
  id: s.id,
  employee: { id: s.employeeId, name: s.employeeName, code: s.employeeCode },
  employedDays: s.employedDays,
  unpaidDays: s.unpaidDays,
  basic: s.basic,
  hra: s.hra,
  conveyance: s.conveyance,
  special: s.special,
  extraPay: s.extraPay,
  extraNote: s.extraNote,
  gross: s.gross,
  pfWages: s.pfWages,
  pfEmployee: s.pfEmployee,
  pension: s.pension,
  pfEmployer: s.pfEmployer,
  pfInsurance: s.pfInsurance,
  esiWages: s.esiWages,
  esiEmployee: s.esiEmployee,
  esiEmployer: s.esiEmployer,
  professionalTax: s.professionalTax,
  incomeTax: s.incomeTax,
  otherDeduction: s.otherDeduction,
  deductionNote: s.deductionNote,
  deductions: money(new Decimal(s.gross).minus(s.net)),
  net: s.net,
  version: s.version,
});

export const listRuns = async (ctx: ModuleCtx) => ({ data: (await repo.listRuns(ctx)).map(runView) });

export async function getRun(ctx: ModuleCtx, id: string): Promise<PayrollRunDetail> {
  const run = found(await repo.findRun(ctx, id));
  const payments = await repo.listPayments(ctx, id);
  const amounts = dueAmounts(run);
  return {
    ...runView(run),
    pfAdmin: run.pfAdmin,
    voucherId: run.voucherId,
    slips: (await repo.listSlips(ctx, id)).map(slipView),
    dues: PAYROLL_DUES.filter((what) => new Decimal(amounts[what]).gt(0)).map((what) => {
      const p = payments.find((x) => x.what === what);
      return { what, amount: amounts[what], payment: p ? { id: p.id, date: p.date, reference: p.reference, voucherId: p.voucherId } : null };
    }),
  };
}

type SlipInputs = Pick<repo.SlipRecord, 'unpaidDays' | 'extraPay' | 'extraNote' | 'professionalTax' | 'incomeTax' | 'otherDeduction' | 'deductionNote'>;

/** Works the whole draft out again from today's employee records, keeping what was typed on each payslip. */
async function recalculate(ctx: ModuleCtx, run: { id: string; month: string }, change?: { slipId: string; inputs: SlipInputs }): Promise<void> {
  const { start, end } = monthBounds(run.month);
  const [settings, rates] = [await repo.settings(ctx), await repo.listRates(ctx)];
  const people = await repo.employedIn(ctx, start, end);
  const pay = await repo.listPay(ctx, null);
  const covered = await repo.coveredByEsi(ctx, esiPeriodStart(run.month), start);
  const slips = new Map((await repo.listSlips(ctx, run.id)).map((s) => [s.employeeId, s]));
  const kept: string[] = [];
  let pfWages = new Decimal(0);
  for (const e of people) {
    const current = slips.get(e.id);
    const typed: SlipInputs =
      change && current?.id === change.slipId ? change.inputs : (current ?? { unpaidDays: '0', extraPay: '0', extraNote: null, professionalTax: e.professionalTax, incomeTax: e.incomeTax, otherDeduction: '0', deductionNote: null });
    const result = payslip({
      month: run.month,
      joinedOn: e.joinedOn,
      leftOn: e.leftOn,
      pay: pay.filter((p) => p.employeeId === e.id),
      rates,
      wageRule: settings.wageRule,
      pfOn: e.pfOn,
      pfFullPay: e.pfFullPay,
      pensionOn: e.pensionOn,
      esiOn: e.esiOn,
      esiCovered: covered.has(e.id),
      unpaidDays: typed.unpaidDays,
      extraPay: typed.extraPay,
      professionalTax: typed.professionalTax,
      incomeTax: typed.incomeTax,
      otherDeduction: typed.otherDeduction,
    });
    if (!result) continue;
    if (change && current?.id === change.slipId && new Decimal(typed.unpaidDays).gt(result.employedDays)) throw fieldError('unpaidDays', 'TOO_LARGE');
    kept.push(e.id);
    pfWages = pfWages.plus(result.pfWages);
    const values = {
      employed_days: result.employedDays,
      unpaid_days: typed.unpaidDays,
      extra_pay: typed.extraPay,
      extra_note: typed.extraNote,
      professional_tax: typed.professionalTax,
      income_tax: typed.incomeTax,
      other_deduction: typed.otherDeduction,
      deduction_note: typed.deductionNote,
      basic: result.basic,
      hra: result.hra,
      conveyance: result.conveyance,
      special: result.special,
      gross: result.gross,
      pf_wages: result.pfWages,
      pf_employee: result.pfEmployee,
      pension: result.pension,
      pf_employer: result.pfEmployer,
      pf_insurance: result.pfInsurance,
      esi_wages: result.esiWages,
      esi_employee: result.esiEmployee,
      esi_employer: result.esiEmployer,
      net: result.net,
      ...changedBy(ctx),
    };
    if (current) await updateRow(ctx, 'payroll_slips', current.id, values);
    else await insertRow(ctx, 'payroll_slips', { run_id: run.id, employee_id: e.id, ...values, created_by: ctx.actor.userId });
  }
  if (kept.length === 0) throw new AppError('PAYROLL_NOBODY_TO_PAY');
  await repo.dropSlips(ctx, run.id, kept);
  const law = rates.find((r) => r.effectiveFrom <= end)!;
  await updateRow(ctx, 'payroll_runs', run.id, { pf_admin: money(pfAdminCharge(pfWages, law.pfAdminRate, law.pfAdminMinimum)), ...changedBy(ctx) });
}

export async function createRun(ctx: ModuleCtx, month: string): Promise<PayrollRunDetail> {
  await lockOn(ctx, 'payroll');
  if (month > (await today(ctx)).slice(0, 7)) throw fieldError('month', 'DATE_RANGE_INVALID');
  if (month < '2019-07') throw fieldError('month', 'DATE_RANGE_INVALID');
  if (await repo.findRunByMonth(ctx, month)) throw new AppError('PAYROLL_MONTH_EXISTS', { month });
  const id = await insertRow(ctx, 'payroll_runs', { month: `${month}-01`, created_by: ctx.actor.userId, ...changedBy(ctx) });
  await recalculate(ctx, { id, month });
  await auditModule(ctx, AUDIT_ACTIONS.PAYROLL_RUN_SAVED, 'payroll_run', id, { month });
  return getRun(ctx, id);
}

async function openRun(ctx: ModuleCtx, id: string, status: 'draft' | 'approved', version?: number): Promise<repo.RunRecord> {
  await lockOn(ctx, 'payroll');
  const run = found(await repo.findRun(ctx, id));
  if (version !== undefined) assertRecordVersion(run.version, version);
  assertState(run.status === status);
  return run;
}

export async function refreshRun(ctx: ModuleCtx, id: string, version: number): Promise<PayrollRunDetail> {
  await recalculate(ctx, await openRun(ctx, id, 'draft', version));
  return getRun(ctx, id);
}
export async function getSlip(ctx: ModuleCtx, id: string): Promise<PayslipDetail> {
  const s = found(await repo.findSlip(ctx, id));
  return { ...slipView(s), company: s.company, month: s.month, status: s.status, designation: s.designation, department: s.department, joinedOn: s.joinedOn, pan: s.pan, uan: s.uan, esiNumber: s.esiNumber, bankAccount: s.bankAccount };
}
export async function updateSlip(ctx: ModuleCtx, id: string, body: PayslipUpdateBody): Promise<PayrollRunDetail> {
  const slip = found(await repo.findSlip(ctx, id));
  const run = await openRun(ctx, slip.runId, 'draft');
  assertRecordVersion(slip.version, body.version);
  const { version: _version, ...inputs } = body;
  await recalculate(ctx, run, { slipId: id, inputs });
  return getRun(ctx, run.id);
}
export async function cancelRun(ctx: ModuleCtx, id: string, version: number): Promise<{ id: string }> {
  const run = await openRun(ctx, id, 'draft', version);
  await updateRow(ctx, 'payroll_runs', id, { status: 'cancelled', ...changedBy(ctx) });
  await auditModule(ctx, AUDIT_ACTIONS.PAYROLL_RUN_SAVED, 'payroll_run', id, { month: run.month, cancelled: true });
  return { id };
}

export async function approveRun(ctx: ModuleCtx, id: string, version: number): Promise<PayrollRunDetail> {
  await assertMayPost(ctx);
  const run = await openRun(ctx, id, 'draft', version);
  const negative = (await repo.listSlips(ctx, id)).find((s) => new Decimal(s.net).lt(0));
  if (negative) throw new AppError('PAYROLL_NET_NEGATIVE', { name: negative.employeeName });
  const l = await accounting.resolveLedgerDefaults(ctx, ['salary_expense', 'salary_contributions', 'salary_payable', 'pf_payable', 'esi_payable', 'professional_tax_payable', 'salary_tax_payable', 'salary_advances']);
  const { end } = monthBounds(run.month);
  const now = await today(ctx);
  const owed = (v: string) => new Decimal(v).neg();
  const voucher = await accounting.postVoucher(ctx, {
    type: 'journal',
    date: end < now ? end : now,
    narration: `Salaries for ${run.month}`,
    lines: voucherLines([
      { ledgerId: l.salary_expense.id, amount: run.gross },
      { ledgerId: l.salary_contributions.id, amount: run.employerShare },
      { ledgerId: l.salary_payable.id, amount: owed(run.net) },
      { ledgerId: l.pf_payable.id, amount: owed(run.pf) },
      { ledgerId: l.esi_payable.id, amount: owed(run.esi) },
      { ledgerId: l.professional_tax_payable.id, amount: owed(run.professionalTax) },
      { ledgerId: l.salary_tax_payable.id, amount: owed(run.incomeTax) },
      { ledgerId: l.salary_advances.id, amount: owed(run.otherDeduction) },
    ]),
    source: { module: MODULE, type: RUN_SOURCE, id },
  });
  await updateRow(ctx, 'payroll_runs', id, { status: 'approved', voucher_id: voucher.id, ...changedBy(ctx) });
  await auditModule(ctx, AUDIT_ACTIONS.PAYROLL_RUN_APPROVED, 'payroll_run', id, { month: run.month, people: run.people });
  return getRun(ctx, id);
}

export async function reopenRun(ctx: ModuleCtx, id: string, body: ReasonBody): Promise<PayrollRunDetail> {
  await assertMayVoid(ctx);
  const run = await openRun(ctx, id, 'approved', body.version);
  if ((await repo.listPayments(ctx, id)).length > 0) throw new AppError('PAYROLL_PAID_OUT');
  await undoVoucher(ctx, MODULE, run.voucherId, body.reason);
  await updateRow(ctx, 'payroll_runs', id, { status: 'draft', voucher_id: null, ...changedBy(ctx) });
  await auditModule(ctx, AUDIT_ACTIONS.PAYROLL_RUN_REOPENED, 'payroll_run', id, { month: run.month, reason: body.reason });
  return getRun(ctx, id);
}

const PAYABLE = { salary: 'salary_payable', pf: 'pf_payable', esi: 'esi_payable', professional_tax: 'professional_tax_payable', income_tax: 'salary_tax_payable' } as const;
const PAID_FOR: Record<PayrollDue, string> = { salary: 'Salaries paid', pf: 'PF paid', esi: 'ESI paid', professional_tax: 'Professional tax paid', income_tax: 'Income tax on salaries paid' };

export async function pay(ctx: ModuleCtx, id: string, body: PayrollPaymentBody): Promise<PayrollRunDetail> {
  await assertMayPost(ctx);
  const run = await openRun(ctx, id, 'approved', body.version);
  const amount = dueAmounts(run)[body.what];
  const done = (await repo.listPayments(ctx, id)).some((p) => p.what === body.what);
  if (done || new Decimal(amount).lte(0)) throw new AppError('PAYROLL_NOTHING_DUE');
  if (body.date < `${run.month}-01`) throw fieldError('date', 'DATE_RANGE_INVALID');
  const key = PAYABLE[body.what];
  const ledger = (await accounting.resolveLedgerDefaults(ctx, [key]))[key];
  const paymentId = await insertRow(ctx, 'payroll_payments', { run_id: id, what: body.what, amount, paid_on: body.date, reference: body.reference, created_by: ctx.actor.userId, ...changedBy(ctx) });
  const voucher = await accounting.postVoucher(ctx, {
    type: 'payment',
    date: body.date,
    narration: `${PAID_FOR[body.what]} for ${run.month}${body.reference ? `, ref ${body.reference}` : ''}`,
    lines: voucherLines([
      { ledgerId: ledger.id, amount },
      { ledgerId: body.paidFromLedgerId, amount: new Decimal(amount).neg() },
    ]),
    source: { module: MODULE, type: PAYMENT_SOURCE, id: paymentId },
  });
  await updateRow(ctx, 'payroll_payments', paymentId, { voucher_id: voucher.id });
  await updateRow(ctx, 'payroll_runs', id, changedBy(ctx));
  await auditModule(ctx, AUDIT_ACTIONS.PAYROLL_PAID, 'payroll_run', id, { month: run.month, what: body.what, date: body.date });
  return getRun(ctx, id);
}

export async function undoPayment(ctx: ModuleCtx, paymentId: string, body: ReasonBody): Promise<PayrollRunDetail> {
  await assertMayVoid(ctx);
  const payment = found(await repo.findPayment(ctx, paymentId));
  const run = await openRun(ctx, payment.runId, 'approved', body.version);
  await undoVoucher(ctx, MODULE, payment.voucherId, body.reason);
  await updateRow(ctx, 'payroll_payments', paymentId, { undone_at: new Date(), ...changedBy(ctx) });
  await updateRow(ctx, 'payroll_runs', run.id, changedBy(ctx));
  await auditModule(ctx, AUDIT_ACTIONS.PAYROLL_PAYMENT_UNDONE, 'payroll_run', run.id, { month: run.month, what: payment.what, reason: body.reason });
  return getRun(ctx, run.id);
}

export async function report(ctx: ModuleCtx, query: PayrollReportQuery): Promise<PayrollReport> {
  const rows = await repo.report(ctx, query);
  const add = (k: 'gross' | 'pf' | 'esi' | 'professionalTax' | 'incomeTax' | 'net' | 'employerShare') => sum(rows.map((r) => r[k]));
  return {
    rows: rows.map(({ id, name, code, ...r }) => ({ employee: { id, name, code }, ...r })),
    total: { gross: add('gross'), pf: add('pf'), esi: add('esi'), professionalTax: add('professionalTax'), incomeTax: add('incomeTax'), net: add('net'), employerShare: add('employerShare') },
  };
}
