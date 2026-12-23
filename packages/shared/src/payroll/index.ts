import { z } from 'zod';

import { ifscShape } from '../masters/bank-accounts.js';
import { isoDay, isoMonth, moneyOrZero, optionalDay, optionalPhone, optionalText, positiveMoney, recordListQuery, recordName, recordVersion, refView } from '../module-common/index.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * Which pay counts for PF and ESI. `labour_code`: basic and special allowance, plus whatever part of HRA and conveyance
 * is above half of the pay. `basic_only`: PF on basic; ESI on everything but conveyance.
 */
export const payrollWageRule = z.enum(['labour_code', 'basic_only']);
export type PayrollWageRule = z.infer<typeof payrollWageRule>;
export const payrollSettingsBody = z.object({ wageRule: payrollWageRule, pfNumber: optionalText(40), esiNumber: optionalText(40), version: recordVersion }).strict();
export type PayrollSettingsBody = z.infer<typeof payrollSettingsBody>;
export const payrollRates = z.object({
  effectiveFrom: z.string(),
  pfCeiling: z.string(),
  pfEmployeeRate: z.string(),
  pfEmployerRate: z.string(),
  pensionRate: z.string(),
  pfInsuranceRate: z.string(),
  pfAdminRate: z.string(),
  pfAdminMinimum: z.string(),
  esiCeiling: z.string(),
  esiEmployeeRate: z.string(),
  esiEmployerRate: z.string(),
  esiExemptDailyWage: z.string(),
});
export type PayrollRates = z.infer<typeof payrollRates>;
export const payrollSettingsView = z.object({ wageRule: payrollWageRule, pfNumber: z.string().nullable(), esiNumber: z.string().nullable(), version: z.number(), rates: z.array(payrollRates) });
export type PayrollSettingsView = z.infer<typeof payrollSettingsView>;

const digits = (length: number) =>
  z
    .string()
    .trim()
    .regex(new RegExp(`^\\d{${length}}$`), VALIDATION_CODES.FORMAT_INVALID)
    .nullable()
    .default(null);

const employeeFields = z
  .object({
    /** Blank gives the next number. */
    code: optionalText(20),
    name: recordName(160),
    designation: optionalText(80),
    department: optionalText(80),
    phone: optionalPhone,
    email: z.string().trim().email(VALIDATION_CODES.EMAIL_INVALID).nullable().default(null),
    joinedOn: isoDay,
    leftOn: optionalDay,
    pan: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{5}\d{4}[A-Z]$/, VALIDATION_CODES.PAN_INVALID)
      .nullable()
      .default(null),
    uan: digits(12),
    esiNumber: digits(10),
    bankAccount: optionalText(34),
    ifsc: ifscShape.nullable().default(null),
    pfOn: z.boolean().default(false),
    /** PF on the whole PF wage instead of stopping at the legal limit. */
    pfFullPay: z.boolean().default(false),
    /** Off for a person who may not join the pension scheme; the employer's whole share then goes to PF. */
    pensionOn: z.boolean().default(true),
    esiOn: z.boolean().default(false),
    /** Usual monthly amounts, copied to each new payslip and changeable there. */
    professionalTax: moneyOrZero,
    incomeTax: moneyOrZero,
  })
  .strict();
const datesInOrder = (v: { joinedOn: string; leftOn: string | null }, ctx: z.RefinementCtx) => {
  if (v.leftOn && v.leftOn < v.joinedOn) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['leftOn'], message: VALIDATION_CODES.DATE_RANGE_INVALID });
};
export const employeePayBody = z
  .object({ effectiveFrom: isoDay, basic: positiveMoney, hra: moneyOrZero, conveyance: moneyOrZero, special: moneyOrZero })
  .strict();
export type EmployeePayBody = z.infer<typeof employeePayBody>;
export const employeeBody = employeeFields.superRefine(datesInOrder);
export type EmployeeBody = z.infer<typeof employeeBody>;
export const employeeUpdateBody = employeeFields.extend({ version: recordVersion }).superRefine(datesInOrder);
export type EmployeeUpdateBody = z.infer<typeof employeeUpdateBody>;
export const employeeListQuery = recordListQuery.extend({ status: z.enum(['working', 'left', 'all']).default('working') });
export type EmployeeListQuery = z.infer<typeof employeeListQuery>;

export const employeePayView = z.object({ id: z.string().uuid(), effectiveFrom: z.string(), basic: z.string(), hra: z.string(), conveyance: z.string(), special: z.string(), total: z.string() });
export type EmployeePayView = z.infer<typeof employeePayView>;
export const employeeView = z.object({
  id: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  designation: z.string().nullable(),
  department: z.string().nullable(),
  joinedOn: z.string(),
  leftOn: z.string().nullable(),
  /** Pay in force today; null until set. */
  monthlyPay: z.string().nullable(),
  version: z.number(),
});
export type EmployeeView = z.infer<typeof employeeView>;
export const employeeDetail = employeeView.extend({
  phone: z.string().nullable(),
  email: z.string().nullable(),
  pan: z.string().nullable(),
  uan: z.string().nullable(),
  esiNumber: z.string().nullable(),
  bankAccount: z.string().nullable(),
  ifsc: z.string().nullable(),
  pfOn: z.boolean(),
  pfFullPay: z.boolean(),
  pensionOn: z.boolean(),
  esiOn: z.boolean(),
  professionalTax: z.string(),
  incomeTax: z.string(),
  pay: z.array(employeePayView),
  slips: z.array(z.object({ id: z.string().uuid(), month: z.string(), gross: z.string(), net: z.string(), approved: z.boolean() })),
});
export type EmployeeDetail = z.infer<typeof employeeDetail>;

export const payrollRunStatus = z.enum(['draft', 'approved', 'cancelled']);
export type PayrollRunStatus = z.infer<typeof payrollRunStatus>;
export const PAYROLL_DUES = ['salary', 'pf', 'esi', 'professional_tax', 'income_tax'] as const;
export const payrollDue = z.enum(PAYROLL_DUES);
export type PayrollDue = z.infer<typeof payrollDue>;

export const payrollRunBody = z.object({ month: isoMonth }).strict();
export type PayrollRunBody = z.infer<typeof payrollRunBody>;
export const payslipUpdateBody = z
  .object({
    /** Whole or half days without pay. */
    unpaidDays: z
      .string()
      .trim()
      .regex(/^\d{1,2}(\.[05])?$/, VALIDATION_CODES.FORMAT_INVALID)
      .nullable()
      .default('0')
      .transform((v) => v ?? '0'),
    /** Bonus, incentive, overtime or arrears: paid in full, and never part of the PF or ESI wage. */
    extraPay: moneyOrZero,
    extraNote: optionalText(120),
    professionalTax: moneyOrZero,
    incomeTax: moneyOrZero,
    /** An advance taken back, or any other recovery. */
    otherDeduction: moneyOrZero,
    deductionNote: optionalText(120),
    version: recordVersion,
  })
  .strict();
export type PayslipUpdateBody = z.infer<typeof payslipUpdateBody>;
export const payrollPaymentBody = z.object({ what: payrollDue, date: isoDay, paidFromLedgerId: z.string({ invalid_type_error: VALIDATION_CODES.REQUIRED }).uuid(VALIDATION_CODES.REQUIRED), reference: optionalText(60), version: recordVersion }).strict();
export type PayrollPaymentBody = z.infer<typeof payrollPaymentBody>;

export const payslipView = z.object({
  id: z.string().uuid(),
  employee: refView.extend({ code: z.string() }),
  employedDays: z.string(),
  unpaidDays: z.string(),
  basic: z.string(),
  hra: z.string(),
  conveyance: z.string(),
  special: z.string(),
  extraPay: z.string(),
  extraNote: z.string().nullable(),
  gross: z.string(),
  pfWages: z.string(),
  pfEmployee: z.string(),
  pension: z.string(),
  pfEmployer: z.string(),
  pfInsurance: z.string(),
  esiWages: z.string(),
  esiEmployee: z.string(),
  esiEmployer: z.string(),
  professionalTax: z.string(),
  incomeTax: z.string(),
  otherDeduction: z.string(),
  deductionNote: z.string().nullable(),
  deductions: z.string(),
  net: z.string(),
  version: z.number(),
});
export type PayslipView = z.infer<typeof payslipView>;
export const payslipDetail = payslipView.extend({
  company: z.string(),
  month: z.string(),
  status: payrollRunStatus,
  designation: z.string().nullable(),
  department: z.string().nullable(),
  joinedOn: z.string(),
  pan: z.string().nullable(),
  uan: z.string().nullable(),
  esiNumber: z.string().nullable(),
  bankAccount: z.string().nullable(),
});
export type PayslipDetail = z.infer<typeof payslipDetail>;

export const payrollRunView = z.object({
  id: z.string().uuid(),
  month: z.string(),
  status: payrollRunStatus,
  people: z.number(),
  gross: z.string(),
  net: z.string(),
  /** Everything the month costs the business: pay plus the employer's own contributions. */
  cost: z.string(),
  unpaid: z.string(),
  version: z.number(),
});
export type PayrollRunView = z.infer<typeof payrollRunView>;
export const payrollRunDetail = payrollRunView.extend({
  pfAdmin: z.string(),
  voucherId: z.string().uuid().nullable(),
  slips: z.array(payslipView),
  dues: z.array(
    z.object({
      what: payrollDue,
      amount: z.string(),
      payment: z.object({ id: z.string().uuid(), date: z.string(), reference: z.string().nullable(), voucherId: z.string().uuid().nullable() }).nullable(),
    }),
  ),
});
export type PayrollRunDetail = z.infer<typeof payrollRunDetail>;

export const payrollReportQuery = z.object({ from: isoMonth, to: isoMonth }).refine((v) => v.from <= v.to, { path: ['to'], message: VALIDATION_CODES.DATE_RANGE_INVALID });
export type PayrollReportQuery = z.infer<typeof payrollReportQuery>;
const reportTotals = z.object({ gross: z.string(), pf: z.string(), esi: z.string(), professionalTax: z.string(), incomeTax: z.string(), net: z.string(), employerShare: z.string() });
export const payrollReport = z.object({ rows: z.array(reportTotals.extend({ employee: refView.extend({ code: z.string() }), months: z.number() })), total: reportTotals });
export type PayrollReport = z.infer<typeof payrollReport>;
