import type { EmployeeListQuery, PayrollDue, PayrollRates, PayrollReportQuery, PayrollRunStatus, PayrollWageRule } from '@books/shared';

import type { PayRow } from './payroll.compute.js';
import { likeTerm, many, one, pageQuery, type ModuleCtx } from '../../common/module-kit.js';

/** Payroll data access. Every query filters `company_id`, except the legal rates, which are the same for everyone. */
type Db = Pick<ModuleCtx, 'client' | 'companyId'>;

export const listRates = (db: Db) =>
  many<PayrollRates>(
    db,
    `SELECT effective_from::text AS "effectiveFrom", pf_ceiling::text AS "pfCeiling", trim_scale(pf_employee_rate)::text AS "pfEmployeeRate", trim_scale(pf_employer_rate)::text AS "pfEmployerRate",
            trim_scale(pension_rate)::text AS "pensionRate", trim_scale(pf_insurance_rate)::text AS "pfInsuranceRate", trim_scale(pf_admin_rate)::text AS "pfAdminRate", pf_admin_minimum::text AS "pfAdminMinimum",
            esi_ceiling::text AS "esiCeiling", trim_scale(esi_employee_rate)::text AS "esiEmployeeRate", trim_scale(esi_employer_rate)::text AS "esiEmployerRate", esi_exempt_daily_wage::text AS "esiExemptDailyWage"
       FROM payroll_rates ORDER BY effective_from DESC`,
    [],
  );

export interface SettingsRecord {
  id: string;
  wageRule: PayrollWageRule;
  pfNumber: string | null;
  esiNumber: string | null;
  version: number;
}
export async function settings(db: Db): Promise<SettingsRecord> {
  await db.client.query('INSERT INTO payroll_settings (company_id) VALUES ($1) ON CONFLICT (company_id) DO NOTHING', [db.companyId]);
  return (await one<SettingsRecord>(db, `SELECT id, wage_rule AS "wageRule", pf_number AS "pfNumber", esi_number AS "esiNumber", version FROM payroll_settings WHERE company_id = $1`, [db.companyId]))!;
}

// ------------------------------------------------------------------ employees

export interface EmployeeRecord {
  id: string;
  code: string;
  name: string;
  designation: string | null;
  department: string | null;
  phone: string | null;
  email: string | null;
  joinedOn: string;
  leftOn: string | null;
  pan: string | null;
  uan: string | null;
  esiNumber: string | null;
  bankAccount: string | null;
  ifsc: string | null;
  pfOn: boolean;
  pfFullPay: boolean;
  pensionOn: boolean;
  esiOn: boolean;
  professionalTax: string;
  incomeTax: string;
  monthlyPay: string | null;
  version: number;
}
const EMPLOYEE = `e.id, e.code, e.name, e.designation, e.department, e.phone, e.email, e.joined_on::text AS "joinedOn", e.left_on::text AS "leftOn", e.pan, e.uan, e.esi_number AS "esiNumber",
  e.bank_account AS "bankAccount", e.ifsc, e.pf_on AS "pfOn", e.pf_full_pay AS "pfFullPay", e.pension_on AS "pensionOn", e.esi_on AS "esiOn", e.professional_tax::text AS "professionalTax",
  e.income_tax::text AS "incomeTax", e.version,
  (SELECT (s.basic + s.hra + s.conveyance + s.special)::text FROM employee_salaries s WHERE s.company_id = e.company_id AND s.employee_id = e.id AND s.effective_from <= $2::date ORDER BY s.effective_from DESC LIMIT 1) AS "monthlyPay"`;

export const listEmployees = (db: Db, q: EmployeeListQuery, today: string) =>
  pageQuery<EmployeeRecord, EmployeeRecord>(
    db,
    q,
    `SELECT ${EMPLOYEE}, count(*) OVER () AS total_rows FROM employees e
      WHERE e.company_id = $1 AND ($3 = 'all' OR ($3 = 'left') = (e.left_on IS NOT NULL AND e.left_on < $2::date))
        AND ($4::text IS NULL OR e.name ILIKE $4 OR e.code ILIKE $4 OR e.department ILIKE $4 OR e.designation ILIKE $4)
      ORDER BY e.name, e.id`,
    [db.companyId, today, q.status, likeTerm(q.search)],
    (r) => r,
  );
export const findEmployee = (db: Db, id: string, today: string) => one<EmployeeRecord>(db, `SELECT ${EMPLOYEE} FROM employees e WHERE e.company_id = $1 AND e.id = $3`, [db.companyId, today, id]);
export const employedIn = (db: Db, start: string, end: string) =>
  many<EmployeeRecord>(db, `SELECT ${EMPLOYEE} FROM employees e WHERE e.company_id = $1 AND e.joined_on <= $2::date AND (e.left_on IS NULL OR e.left_on >= $3::date) ORDER BY e.name, e.id`, [db.companyId, end, start]);

export const listPay = (db: Db, employeeId: string | null) =>
  many<PayRow & { id: string; employeeId: string; total: string }>(
    db,
    `SELECT id, employee_id AS "employeeId", effective_from::text AS "effectiveFrom", basic::text, hra::text, conveyance::text, special::text, (basic + hra + conveyance + special)::text AS total
       FROM employee_salaries WHERE company_id = $1 AND ($2::uuid IS NULL OR employee_id = $2) ORDER BY effective_from DESC`,
    [db.companyId, employeeId],
  );
export const employeeSlips = (db: Db, employeeId: string) =>
  many<{ id: string; month: string; gross: string; net: string; approved: boolean }>(
    db,
    `SELECT s.id, to_char(r.month, 'YYYY-MM') AS month, s.gross::text, s.net::text, r.status = 'approved' AS approved
       FROM payroll_slips s JOIN payroll_runs r ON r.company_id = s.company_id AND r.id = s.run_id
      WHERE s.company_id = $1 AND s.employee_id = $2 AND r.status <> 'cancelled' ORDER BY r.month DESC`,
    [db.companyId, employeeId],
  );
/** The latest approved month in which this person was paid. */
export const lastApprovedMonth = async (db: Db, employeeId: string): Promise<string | null> =>
  (
    await one<{ month: string | null }>(
      db,
      `SELECT to_char(max(r.month), 'YYYY-MM') AS month FROM payroll_slips s JOIN payroll_runs r ON r.company_id = s.company_id AND r.id = s.run_id
        WHERE s.company_id = $1 AND s.employee_id = $2 AND r.status = 'approved'`,
      [db.companyId, employeeId],
    )
  )?.month ?? null;
export async function savePay(db: Db, employeeId: string, p: PayRow, userId: string): Promise<void> {
  await db.client.query(
    `INSERT INTO employee_salaries (company_id, employee_id, effective_from, basic, hra, conveyance, special, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)
     ON CONFLICT (company_id, employee_id, effective_from)
     DO UPDATE SET basic = EXCLUDED.basic, hra = EXCLUDED.hra, conveyance = EXCLUDED.conveyance, special = EXCLUDED.special, updated_by = EXCLUDED.updated_by, updated_at = now(), version = employee_salaries.version + 1`,
    [db.companyId, employeeId, p.effectiveFrom, p.basic, p.hra, p.conveyance, p.special, userId],
  );
}

// ------------------------------------------------------------------ runs

export interface RunRecord {
  id: string;
  month: string;
  status: PayrollRunStatus;
  pfAdmin: string;
  voucherId: string | null;
  version: number;
  people: number;
  gross: string;
  net: string;
  pf: string;
  esi: string;
  professionalTax: string;
  incomeTax: string;
  otherDeduction: string;
  employerShare: string;
  paid: string;
}
const RUN = `SELECT r.id, to_char(r.month, 'YYYY-MM') AS month, r.status, r.pf_admin::text AS "pfAdmin", r.voucher_id AS "voucherId", r.version, t.people, t.gross::text, t.net::text,
    (t.pf + r.pf_admin)::text AS pf, t.esi::text, t.pt::text AS "professionalTax", t.tax::text AS "incomeTax", t.other::text AS "otherDeduction", (t.employer + r.pf_admin)::text AS "employerShare",
    (SELECT COALESCE(sum(p.amount), 0)::text FROM payroll_payments p WHERE p.company_id = r.company_id AND p.run_id = r.id AND p.undone_at IS NULL) AS paid
  FROM payroll_runs r,
  LATERAL (SELECT count(*)::int AS people, COALESCE(sum(gross), 0) AS gross, COALESCE(sum(net), 0) AS net, COALESCE(sum(pf_employee + pension + pf_employer + pf_insurance), 0) AS pf,
      COALESCE(sum(esi_employee + esi_employer), 0) AS esi, COALESCE(sum(professional_tax), 0) AS pt, COALESCE(sum(income_tax), 0) AS tax, COALESCE(sum(other_deduction), 0) AS other,
      COALESCE(sum(pension + pf_employer + pf_insurance + esi_employer), 0) AS employer
    FROM payroll_slips s WHERE s.company_id = r.company_id AND s.run_id = r.id) t`;
export const listRuns = (db: Db) => many<RunRecord>(db, `${RUN} WHERE r.company_id = $1 AND r.status <> 'cancelled' ORDER BY r.month DESC LIMIT 120`, [db.companyId]);
export const findRun = (db: Db, id: string) => one<RunRecord>(db, `${RUN} WHERE r.company_id = $1 AND r.id = $2`, [db.companyId, id]);
export const findRunByMonth = (db: Db, month: string) => one<{ id: string }>(db, `SELECT id FROM payroll_runs WHERE company_id = $1 AND month = $2 AND status <> 'cancelled'`, [db.companyId, `${month}-01`]);

export interface SlipRecord {
  company: string;
  id: string;
  runId: string;
  month: string;
  status: PayrollRunStatus;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  designation: string | null;
  department: string | null;
  joinedOn: string;
  pan: string | null;
  uan: string | null;
  esiNumber: string | null;
  bankAccount: string | null;
  employedDays: string;
  unpaidDays: string;
  basic: string;
  hra: string;
  conveyance: string;
  special: string;
  extraPay: string;
  extraNote: string | null;
  gross: string;
  pfWages: string;
  pfEmployee: string;
  pension: string;
  pfEmployer: string;
  pfInsurance: string;
  esiWages: string;
  esiEmployee: string;
  esiEmployer: string;
  professionalTax: string;
  incomeTax: string;
  otherDeduction: string;
  deductionNote: string | null;
  net: string;
  version: number;
}
const SLIP = `SELECT c.name AS company, s.id, s.run_id AS "runId", to_char(r.month, 'YYYY-MM') AS month, r.status, s.employee_id AS "employeeId", e.name AS "employeeName", e.code AS "employeeCode", e.designation, e.department,
    e.joined_on::text AS "joinedOn", e.pan, e.uan, e.esi_number AS "esiNumber", e.bank_account AS "bankAccount", trim_scale(s.employed_days)::text AS "employedDays", trim_scale(s.unpaid_days)::text AS "unpaidDays",
    s.basic::text, s.hra::text, s.conveyance::text, s.special::text, s.extra_pay::text AS "extraPay", s.extra_note AS "extraNote", s.gross::text, s.pf_wages::text AS "pfWages", s.pf_employee::text AS "pfEmployee",
    s.pension::text, s.pf_employer::text AS "pfEmployer", s.pf_insurance::text AS "pfInsurance", s.esi_wages::text AS "esiWages", s.esi_employee::text AS "esiEmployee", s.esi_employer::text AS "esiEmployer",
    s.professional_tax::text AS "professionalTax", s.income_tax::text AS "incomeTax", s.other_deduction::text AS "otherDeduction", s.deduction_note AS "deductionNote", s.net::text, s.version
  FROM payroll_slips s JOIN payroll_runs r ON r.company_id = s.company_id AND r.id = s.run_id JOIN employees e ON e.company_id = s.company_id AND e.id = s.employee_id JOIN companies c ON c.id = s.company_id`;
export const listSlips = (db: Db, runId: string) => many<SlipRecord>(db, `${SLIP} WHERE s.company_id = $1 AND s.run_id = $2 ORDER BY e.name, e.id`, [db.companyId, runId]);
export const findSlip = (db: Db, id: string) => one<SlipRecord>(db, `${SLIP} WHERE s.company_id = $1 AND s.id = $2 AND r.status <> 'cancelled'`, [db.companyId, id]);
/** Draft payslips of people who no longer belong in the month. */
export async function dropSlips(db: Db, runId: string, keep: string[]): Promise<void> {
  await db.client.query('DELETE FROM payroll_slips WHERE company_id = $1 AND run_id = $2 AND NOT (employee_id = ANY($3::uuid[]))', [db.companyId, runId, keep]);
}
/** People with an ESI contribution on another payslip between two months (the later one not counted). */
export const coveredByEsi = async (db: Db, from: string, before: string): Promise<Set<string>> =>
  new Set(
    (
      await many<{ id: string }>(
        db,
        `SELECT DISTINCT s.employee_id AS id FROM payroll_slips s JOIN payroll_runs r ON r.company_id = s.company_id AND r.id = s.run_id
          WHERE s.company_id = $1 AND r.status <> 'cancelled' AND r.month >= $2::date AND r.month < $3::date AND s.esi_employer > 0`,
        [db.companyId, from, before],
      )
    ).map((r) => r.id),
  );

export interface PaymentRecord {
  id: string;
  runId: string;
  what: PayrollDue;
  date: string;
  reference: string | null;
  voucherId: string | null;
}
const PAYMENT = `SELECT id, run_id AS "runId", what, paid_on::text AS date, reference, voucher_id AS "voucherId" FROM payroll_payments WHERE company_id = $1 AND undone_at IS NULL`;
export const listPayments = (db: Db, runId: string) => many<PaymentRecord>(db, `${PAYMENT} AND run_id = $2`, [db.companyId, runId]);
export const findPayment = (db: Db, id: string) => one<PaymentRecord>(db, `${PAYMENT} AND id = $2`, [db.companyId, id]);

export interface ReportRow {
  id: string;
  name: string;
  code: string;
  months: number;
  gross: string;
  pf: string;
  esi: string;
  professionalTax: string;
  incomeTax: string;
  net: string;
  employerShare: string;
}
export const report = (db: Db, q: PayrollReportQuery) =>
  many<ReportRow>(
    db,
    `SELECT e.id, e.name, e.code, count(*)::int AS months, sum(s.gross)::text AS gross, sum(s.pf_employee)::text AS pf, sum(s.esi_employee)::text AS esi, sum(s.professional_tax)::text AS "professionalTax",
            sum(s.income_tax)::text AS "incomeTax", sum(s.net)::text AS net, sum(s.pension + s.pf_employer + s.pf_insurance + s.esi_employer)::text AS "employerShare"
       FROM payroll_slips s JOIN payroll_runs r ON r.company_id = s.company_id AND r.id = s.run_id JOIN employees e ON e.company_id = s.company_id AND e.id = s.employee_id
      WHERE s.company_id = $1 AND r.status = 'approved' AND r.month BETWEEN $2::date AND $3::date GROUP BY e.id, e.name, e.code ORDER BY e.name, e.id`,
    [db.companyId, `${q.from}-01`, `${q.to}-01`],
  );

/** Whether another person who still works here has this PAN. */
export async function panInUse(ctx: ModuleCtx, pan: string, exceptId: string | null): Promise<boolean> {
  return (await one(ctx, `SELECT 1 FROM employees WHERE company_id = $1 AND pan = $2 AND left_on IS NULL AND id IS DISTINCT FROM $3 LIMIT 1`, [ctx.companyId, pan, exceptId])) !== null;
}
