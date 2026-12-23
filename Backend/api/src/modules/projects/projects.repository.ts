import type { ProjectBilling, ProjectCandidateView, ProjectHoursQuery, ProjectListQuery, ProjectStatus, ProjectTimeQuery, ProjectTimeView, RecordListQuery } from '@books/shared';

import { likeTerm, many, one, pageQuery, type ModuleCtx } from '../../common/module-kit.js';

/**
 * Job-costing data access. Every query filters `company_id`. Money made and spent is read live from the posted entries
 * (accounting's tables) through the project's tags, so a voided entry leaves the project by itself.
 */
type Db = Pick<ModuleCtx, 'client' | 'companyId'>;

/** A time row is open for billing when it is on no invoice, or that invoice came to nothing. */
const OPEN = `t.billable AND (t.invoice_id IS NULL OR d.status IN ('discarded', 'voided'))`;
const TIME_FROM = `FROM project_time t LEFT JOIN sales_documents d ON d.company_id = t.company_id AND d.id = t.invoice_id`;
const AMOUNT = `round(t.hours * t.bill_rate, 2)`;

export interface ProjectRecord {
  id: string;
  code: string;
  name: string;
  customerId: string | null;
  customerName: string | null;
  billing: ProjectBilling;
  status: ProjectStatus;
  startOn: string | null;
  endOn: string | null;
  contractValue: string | null;
  budgetCost: string | null;
  budgetHours: string | null;
  notes: string | null;
  hours: string;
  timeCost: string;
  unbilled: string;
  version: number;
}
const PROJECT = `p.id, p.code, p.name, p.customer_id AS "customerId", c.name AS "customerName", p.billing, p.status, p.start_on::text AS "startOn", p.end_on::text AS "endOn", p.contract_value::text AS "contractValue",
  p.budget_cost::text AS "budgetCost", trim_scale(p.budget_hours)::text AS "budgetHours", p.notes, p.version, h.hours, h."timeCost", h.unbilled`;
const PROJECT_FROM = `FROM projects p LEFT JOIN parties c ON c.company_id = p.company_id AND c.id = p.customer_id,
  LATERAL (SELECT trim_scale(COALESCE(sum(t.hours), 0))::text AS hours, COALESCE(sum(round(t.hours * t.cost_rate, 2)), 0)::numeric(18,2)::text AS "timeCost",
      COALESCE(sum(${AMOUNT}) FILTER (WHERE ${OPEN}), 0)::numeric(18,2)::text AS unbilled
    ${TIME_FROM} WHERE t.company_id = p.company_id AND t.project_id = p.id) h`;
export const listProjects = (db: Db, q: ProjectListQuery) =>
  pageQuery<ProjectRecord, ProjectRecord>(
    db,
    q,
    `SELECT ${PROJECT}, count(*) OVER () AS total_rows ${PROJECT_FROM}
      WHERE p.company_id = $1 AND ($2 = 'all' OR p.status = $2) AND ($3::text IS NULL OR p.name ILIKE $3 OR p.code ILIKE $3 OR c.name ILIKE $3) ORDER BY p.created_at DESC, p.id`,
    [db.companyId, q.status, likeTerm(q.search)],
    (r) => r,
  );
export const allProjects = (db: Db) => many<ProjectRecord>(db, `SELECT ${PROJECT} ${PROJECT_FROM} WHERE p.company_id = $1 ORDER BY p.status, p.name, p.id`, [db.companyId]);
export const findProject = (db: Db, id: string) => one<ProjectRecord>(db, `SELECT ${PROJECT} ${PROJECT_FROM} WHERE p.company_id = $1 AND p.id = $2`, [db.companyId, id]);

// ------------------------------------------------------------------ people and time

export interface PersonRecord {
  id: string;
  name: string;
  billRate: string;
  costRate: string;
  active: boolean;
  version: number;
}
const PERSON = `SELECT id, name, trim_scale(bill_rate)::text AS "billRate", trim_scale(cost_rate)::text AS "costRate", active, version FROM project_people WHERE company_id = $1`;
export const listPeople = (db: Db) => many<PersonRecord>(db, `${PERSON} ORDER BY active DESC, name`, [db.companyId]);
export const findPerson = (db: Db, id: string) => one<PersonRecord>(db, `${PERSON} AND id = $2`, [db.companyId, id]);

export interface TimeRecord {
  id: string;
  projectId: string;
  projectName: string;
  personId: string;
  personName: string;
  date: string;
  hours: string;
  note: string | null;
  billable: boolean;
  billRate: string;
  amount: string;
  invoiceId: string | null;
  invoiceNumber: string | null;
  open: boolean;
  version: number;
}
const TIME = `SELECT t.id, t.project_id AS "projectId", p.name AS "projectName", t.person_id AS "personId", w.name AS "personName", t.worked_on::text AS date, trim_scale(t.hours)::text AS hours, t.note, t.billable,
    trim_scale(t.bill_rate)::text AS "billRate", ${AMOUNT}::text AS amount, CASE WHEN d.status IN ('discarded', 'voided') THEN NULL ELSE t.invoice_id END AS "invoiceId", d.number AS "invoiceNumber", ${OPEN} AS open, t.version`;
const TIME_JOINS = `${TIME_FROM} JOIN projects p ON p.company_id = t.company_id AND p.id = t.project_id JOIN project_people w ON w.company_id = t.company_id AND w.id = t.person_id`;
export const mapTime = (r: TimeRecord): ProjectTimeView => ({
  id: r.id,
  project: { id: r.projectId, name: r.projectName },
  person: { id: r.personId, name: r.personName },
  date: r.date,
  hours: r.hours,
  note: r.note,
  billable: r.billable,
  amount: r.billable ? r.amount : '0.00',
  invoice: r.invoiceId ? { id: r.invoiceId, number: r.invoiceNumber } : null,
  version: r.version,
});
export const listTime = (db: Db, q: ProjectTimeQuery) =>
  pageQuery(
    db,
    q,
    `${TIME}, count(*) OVER () AS total_rows ${TIME_JOINS}
      WHERE t.company_id = $1 AND ($2::uuid IS NULL OR t.project_id = $2) AND ($3::uuid IS NULL OR t.person_id = $3) AND ($4 = 'all' OR ${OPEN}) ORDER BY t.worked_on DESC, t.created_at DESC, t.id`,
    [db.companyId, q.projectId ?? null, q.personId ?? null, q.show],
    mapTime,
  );
export const findTime = (db: Db, id: string) => one<TimeRecord>(db, `${TIME} ${TIME_JOINS} WHERE t.company_id = $1 AND t.id = $2`, [db.companyId, id]);
export const findTimes = (db: Db, projectId: string, ids: string[]) =>
  many<TimeRecord>(db, `${TIME} ${TIME_JOINS} WHERE t.company_id = $1 AND t.project_id = $2 AND t.id = ANY($3::uuid[]) ORDER BY w.name, t.worked_on`, [db.companyId, projectId, ids]);
export async function markBilled(db: Db, ids: string[], invoiceId: string): Promise<void> {
  await db.client.query('UPDATE project_time SET invoice_id = $3, version = version + 1, updated_at = now() WHERE company_id = $1 AND id = ANY($2::uuid[])', [db.companyId, ids, invoiceId]);
}
export async function removeRow(db: Db, table: 'project_time' | 'project_entries', id: string): Promise<void> {
  await db.client.query(`DELETE FROM ${table} WHERE company_id = $1 AND id = $2`, [db.companyId, id]);
}
export const hoursByPerson = (db: Db, q: ProjectHoursQuery) =>
  many<{ personId: string; personName: string; projectId: string; projectName: string; hours: string; billableHours: string; amount: string }>(
    db,
    `SELECT w.id AS "personId", w.name AS "personName", p.id AS "projectId", p.name AS "projectName", trim_scale(sum(t.hours))::text AS hours, trim_scale(COALESCE(sum(t.hours) FILTER (WHERE t.billable), 0))::text AS "billableHours",
            COALESCE(sum(${AMOUNT}) FILTER (WHERE t.billable), 0)::numeric(18,2)::text AS amount
       ${TIME_JOINS} WHERE t.company_id = $1 AND t.worked_on BETWEEN $2 AND $3 GROUP BY w.id, w.name, p.id, p.name ORDER BY w.name, p.name`,
    [db.companyId, q.from, q.to],
  );

// ------------------------------------------------------------------ entries in the books

/** Income and expense of one posted entry; other lines (tax, bank, party) are left out. */
const ENTRY_AMOUNTS = `SELECT COALESCE(sum(l.credit - l.debit) FILTER (WHERE g.nature = 'income'), 0) AS income, COALESCE(sum(l.debit - l.credit) FILTER (WHERE g.nature = 'expense'), 0) AS expense
    FROM voucher_lines l JOIN ledgers a ON a.company_id = l.company_id AND a.id = l.ledger_id JOIN ledger_groups g ON g.id = a.group_id
   WHERE l.company_id = v.company_id AND l.voucher_id = v.id AND l.voucher_version = v.version AND g.nature IN ('income', 'expense')`;
/** The live posted entry behind a tag. */
const TAGGED = `v.company_id = e.company_id AND v.status = 'posted' AND ((e.source_id IS NOT NULL AND v.source_type = e.source_type AND v.source_id = e.source_id) OR (e.source_id IS NULL AND v.id = e.voucher_id))`;

export interface EntryRecord {
  id: string;
  projectId: string;
  share: string;
  sourceType: string | null;
  sourceId: string | null;
  voucherId: string | null;
  number: string | null;
  date: string | null;
  narration: string | null;
  income: string;
  expense: string;
}
export const listEntries = (db: Db, projectId: string) =>
  many<EntryRecord>(
    db,
    `SELECT e.id, e.project_id AS "projectId", trim_scale(e.share)::text AS share, e.source_type AS "sourceType", e.source_id AS "sourceId", v.id AS "voucherId", v.number, v.voucher_date::text AS date, v.narration,
            round(COALESCE(x.income, 0) * e.share / 100, 2)::text AS income, round(COALESCE(x.expense, 0) * e.share / 100, 2)::text AS expense
       FROM project_entries e LEFT JOIN vouchers v ON ${TAGGED} LEFT JOIN LATERAL (${ENTRY_AMOUNTS}) x ON v.id IS NOT NULL
      WHERE e.company_id = $1 AND e.project_id = $2 ORDER BY v.voucher_date DESC NULLS FIRST, e.created_at DESC`,
    [db.companyId, projectId],
  );
export const findEntry = (db: Db, id: string) => one<{ id: string; projectId: string }>(db, `SELECT id, project_id AS "projectId" FROM project_entries WHERE company_id = $1 AND id = $2`, [db.companyId, id]);

/** Income and expense per project: its share of tagged entries, plus lines tagged one by one in entries that are not. */
export const totals = (db: Db, projectId: string | null) =>
  many<{ projectId: string; revenue: string; costs: string }>(
    db,
    `SELECT s.project_id AS "projectId", sum(s.income)::numeric(18,2)::text AS revenue, sum(s.expense)::numeric(18,2)::text AS costs FROM (
       SELECT e.project_id, round(x.income * e.share / 100, 2) AS income, round(x.expense * e.share / 100, 2) AS expense
         FROM project_entries e JOIN vouchers v ON ${TAGGED}, LATERAL (${ENTRY_AMOUNTS}) x WHERE e.company_id = $1 AND ($2::uuid IS NULL OR e.project_id = $2)
       UNION ALL
       SELECT l.project_id, CASE WHEN g.nature = 'income' THEN l.credit - l.debit ELSE 0 END, CASE WHEN g.nature = 'expense' THEN l.debit - l.credit ELSE 0 END
         FROM voucher_lines l JOIN vouchers v ON v.company_id = l.company_id AND v.id = l.voucher_id AND v.version = l.voucher_version AND v.status = 'posted'
              JOIN ledgers a ON a.company_id = l.company_id AND a.id = l.ledger_id JOIN ledger_groups g ON g.id = a.group_id AND g.nature IN ('income', 'expense')
        WHERE l.company_id = $1 AND l.project_id IS NOT NULL AND ($2::uuid IS NULL OR l.project_id = $2)
          AND NOT EXISTS (SELECT 1 FROM project_entries e WHERE e.company_id = l.company_id AND e.project_id = l.project_id AND ${TAGGED})
     ) s GROUP BY s.project_id`,
    [db.companyId, projectId],
  );

interface CandidateRecord extends ProjectCandidateView {
  sourceType: string | null;
  sourceId: string | null;
}
const CANDIDATE = `SELECT v.id, v.number, v.voucher_date::text AS date, v.narration, v.source_type AS "sourceType", v.source_id AS "sourceId", x.income::numeric(18,2)::text AS income, x.expense::numeric(18,2)::text AS expense,
    trim_scale(100 - s.used)::text AS "shareLeft"`;
const CANDIDATE_FROM = `FROM vouchers v, LATERAL (${ENTRY_AMOUNTS}) x, LATERAL (SELECT COALESCE(sum(e.share), 0) AS used FROM project_entries e WHERE e.company_id = v.company_id AND ${TAGGED}) s
  WHERE v.company_id = $1 AND v.status = 'posted' AND (x.income <> 0 OR x.expense <> 0)`;
export const listCandidates = (db: Db, q: RecordListQuery) =>
  pageQuery<CandidateRecord, ProjectCandidateView>(
    db,
    q,
    `${CANDIDATE}, count(*) OVER () AS total_rows ${CANDIDATE_FROM} AND s.used < 100 AND ($2::text IS NULL OR v.number ILIKE $2 OR v.narration ILIKE $2) ORDER BY v.voucher_date DESC, v.id`,
    [db.companyId, likeTerm(q.search)],
    ({ id, number, date, narration, income, expense, shareLeft }) => ({ id, number, date, narration, income, expense, shareLeft }),
  );
export const findCandidate = (db: Db, voucherId: string) => one<CandidateRecord>(db, `${CANDIDATE} ${CANDIDATE_FROM} AND v.id = $2`, [db.companyId, voucherId]);
