import type { LoanInterestReport, LoanKind, LoanListQuery, LoanStatus, Paginated, RepaymentKind } from '@books/shared';

import type { EarlierTerms } from './loans.compute.js';
import { likeTerm, many, one, pageQuery, type ModuleCtx } from '../../common/module-kit.js';

/** Loan data access. Every query filters `company_id`. Ledger and party names are read for display only. */
type Db = Pick<ModuleCtx, 'client' | 'companyId'>;

export interface LoanRecord {
  id: string;
  code: string;
  name: string;
  kind: LoanKind;
  status: LoanStatus;
  lenderId: string | null;
  lenderName: string | null;
  accountNumber: string | null;
  principal: string;
  annualRate: string;
  months: number;
  emi: string;
  startDate: string;
  firstDueDate: string;
  ledgerId: string | null;
  ledgerName: string | null;
  receiptVoucherId: string | null;
  notes: string | null;
  outstanding: string;
  paidCount: number;
  changes: EarlierTerms[];
  version: number;
}
const COLUMNS = `l.id, l.code, l.name, l.kind, l.status, l.lender_id AS "lenderId", p.name AS "lenderName", l.account_number AS "accountNumber", l.principal::text AS principal,
  trim_scale(l.annual_rate)::text AS "annualRate", l.months, l.emi::text AS emi, l.start_date::text AS "startDate", l.first_due_date::text AS "firstDueDate", l.ledger_id AS "ledgerId",
  g.name AS "ledgerName", l.receipt_voucher_id AS "receiptVoucherId", l.notes, (l.principal - r.paid)::text AS outstanding, r.emis AS "paidCount", l.version,
  (SELECT COALESCE(json_agg(json_build_object('effectiveOn', c.effective_on::text, 'rate', c.old_rate::text, 'emi', c.old_emi::text) ORDER BY c.created_at, c.id), '[]')
     FROM loan_rate_changes c WHERE c.company_id = l.company_id AND c.loan_id = l.id) AS changes`;
const FROM = `FROM loans l LEFT JOIN parties p ON p.company_id = l.company_id AND p.id = l.lender_id LEFT JOIN ledgers g ON g.company_id = l.company_id AND g.id = l.ledger_id,
  LATERAL (SELECT COALESCE(sum(x.principal), 0)::numeric(18,2) AS paid, count(*) FILTER (WHERE x.kind = 'emi')::int AS emis
             FROM loan_repayments x WHERE x.company_id = l.company_id AND x.loan_id = l.id AND x.voided_at IS NULL) r`;

export async function listLoans(db: Db, q: LoanListQuery): Promise<Paginated<LoanRecord>> {
  return pageQuery<LoanRecord, LoanRecord>(
    db,
    q,
    `SELECT ${COLUMNS}, count(*) OVER ()::text AS total_rows ${FROM} WHERE l.company_id = $1 AND ($2 = 'all' OR l.status = $2)
        AND ($3::text IS NULL OR l.name ILIKE $3 OR l.code ILIKE $3 OR l.account_number ILIKE $3 OR p.name ILIKE $3) ORDER BY l.code DESC`,
    [db.companyId, q.status, likeTerm(q.search)],
    (r) => r,
  );
}
export const findLoan = (db: Db, id: string) => one<LoanRecord>(db, `SELECT ${COLUMNS} ${FROM} WHERE l.company_id = $1 AND l.id = $2`, [db.companyId, id]);
export const listActive = (db: Db) => many<LoanRecord>(db, `SELECT ${COLUMNS} ${FROM} WHERE l.company_id = $1 AND l.status = 'active' ORDER BY l.code`, [db.companyId]);

export interface RepaymentRow {
  id: string;
  seq: string;
  kind: RepaymentKind;
  number: number | null;
  date: string;
  principal: string;
  interest: string;
  charges: string;
  voucherId: string | null;
}
/** `seq` orders repayments and rate changes by when they were entered. */
export const listRepayments = (db: Db, loanId: string) =>
  many<RepaymentRow>(
    db,
    `SELECT id, to_char(created_at, 'YYYYMMDDHH24MISSUS') AS seq, kind, number, paid_on::text AS date, principal::text AS principal, interest::text AS interest, charges::text AS charges, voucher_id AS "voucherId"
       FROM loan_repayments WHERE company_id = $1 AND loan_id = $2 AND voided_at IS NULL ORDER BY created_at, id`,
    [db.companyId, loanId],
  );
export async function lastRepaymentDate(db: Db, loanId: string): Promise<string | null> {
  const row = await one<{ last: string | null }>(db, `SELECT max(paid_on)::text AS last FROM loan_repayments WHERE company_id = $1 AND loan_id = $2 AND voided_at IS NULL`, [db.companyId, loanId]);
  return row?.last ?? null;
}
/** Answers the instalment that applied before this repayment. */
export async function voidRepayment(db: Db, id: string, reason: string): Promise<string> {
  const row = await one<{ emi: string }>(
    db,
    `UPDATE loan_repayments SET voided_at = now(), void_reason = $3, version = version + 1, updated_at = now() WHERE company_id = $1 AND id = $2 AND voided_at IS NULL RETURNING emi_before::text AS emi`,
    [db.companyId, id, reason],
  );
  return row!.emi;
}
export const listRateChanges = (db: Db, loanId: string) =>
  many<{ id: string; seq: string; effectiveOn: string; oldRate: string; newRate: string; oldEmi: string; newEmi: string }>(
    db,
    `SELECT id, to_char(created_at, 'YYYYMMDDHH24MISSUS') AS seq, effective_on::text AS "effectiveOn", trim_scale(old_rate)::text AS "oldRate", trim_scale(new_rate)::text AS "newRate", old_emi::text AS "oldEmi", new_emi::text AS "newEmi"
       FROM loan_rate_changes WHERE company_id = $1 AND loan_id = $2 ORDER BY created_at`,
    [db.companyId, loanId],
  );

export const yearFigures = (db: Db, from: string, to: string) =>
  many<LoanInterestReport['rows'][number]>(
    db,
    `SELECT l.id, l.code, l.name, l.kind,
            (CASE WHEN l.start_date < $2 THEN l.principal ELSE 0 END - r.before)::numeric(18,2)::text AS opening,
            (CASE WHEN l.start_date >= $2 THEN l.principal ELSE 0 END)::numeric(18,2)::text AS borrowed,
            r.principal::text AS "principalPaid", r.interest::text AS "interestPaid", r.charges::text AS "chargesPaid", (l.principal - r.before - r.principal)::text AS closing
       FROM loans l, LATERAL (SELECT COALESCE(sum(principal) FILTER (WHERE paid_on < $2), 0)::numeric(18,2) AS before,
                COALESCE(sum(principal) FILTER (WHERE paid_on BETWEEN $2 AND $3), 0)::numeric(18,2) AS principal,
                COALESCE(sum(interest) FILTER (WHERE paid_on BETWEEN $2 AND $3), 0)::numeric(18,2) AS interest,
                COALESCE(sum(charges) FILTER (WHERE paid_on BETWEEN $2 AND $3), 0)::numeric(18,2) AS charges
           FROM loan_repayments x WHERE x.company_id = l.company_id AND x.loan_id = l.id AND x.voided_at IS NULL) r
      WHERE l.company_id = $1 AND l.start_date <= $3::date AND (l.principal > r.before OR r.principal > 0) ORDER BY l.code`,
    [db.companyId, from, to],
  );
