import type { TaskOccurrence } from '@books/shared';
import type { PoolClient } from 'pg';

import type { RuleRow } from './tasks.types.js';

/** T-2602 - SQL only, for repeating firm work. Every statement is scoped to one firm on top of RLS. */

interface RuleDbRow {
  id: string;
  title: string;
  notes: string | null;
  priority: RuleRow['priority'];
  frequency: RuleRow['frequency'];
  due_day: number;
  due_month_offset: number;
  lead_days: number;
  applies_to: RuleRow['appliesTo'];
  companies: { id: string; name: string }[] | null;
  client_count: number;
  assign_to: RuleRow['assignTo'];
  assignee_id: string | null;
  assignee_name: string | null;
  active: boolean;
  covered_from: string;
  version: number;
  created_by: string;
}

/** The clients of rule `r`: active engagements only, narrowed by who the rule applies to. */
const TARGETS = `FROM ca_firm_clients e JOIN companies c ON c.id = e.company_id
  WHERE e.ca_firm_id = r.ca_firm_id AND e.status = 'active'
    AND (r.applies_to = 'all'
      OR (r.applies_to = 'gst' AND c.gstin IS NOT NULL)
      OR (r.applies_to = 'selected' AND EXISTS (SELECT 1 FROM firm_task_rule_clients x WHERE x.rule_id = r.id AND x.company_id = e.company_id)))`;

const toRule = (r: RuleDbRow): RuleRow => ({
  id: r.id,
  title: r.title,
  notes: r.notes,
  priority: r.priority,
  frequency: r.frequency,
  dueDay: r.due_day,
  dueMonthOffset: r.due_month_offset,
  leadDays: r.lead_days,
  appliesTo: r.applies_to,
  companies: r.companies ?? [],
  clientCount: r.client_count,
  assignTo: r.assign_to,
  assignee: r.assignee_id !== null ? { id: r.assignee_id, name: r.assignee_name ?? '' } : null,
  active: r.active,
  coveredFrom: r.covered_from,
  version: r.version,
  createdBy: r.created_by,
});

export async function listRules(client: PoolClient, firmId: string, id?: string): Promise<RuleRow[]> {
  const { rows } = await client.query<RuleDbRow>(
    `SELECT r.id, r.title, r.notes, r.priority, r.frequency, r.due_day, r.due_month_offset, r.lead_days, r.applies_to,
            (SELECT json_agg(json_build_object('id', c.id, 'name', c.name) ORDER BY c.name, c.id) FROM firm_task_rule_clients x JOIN companies c ON c.id = x.company_id WHERE x.rule_id = r.id) AS companies,
            (SELECT count(*)::int ${TARGETS}) AS client_count,
            r.assign_to, r.assignee_id, u.full_name AS assignee_name, r.active, r.covered_from::text AS covered_from, r.version, r.created_by
       FROM firm_task_rules r LEFT JOIN users u ON u.id = r.assignee_id
      WHERE r.ca_firm_id = $1 AND r.deleted_at IS NULL AND ($2::uuid IS NULL OR r.id = $2)
      ORDER BY r.active DESC, r.title, r.id`,
    [firmId, id ?? null],
  );
  return rows.map(toRule);
}

/** Holds the rule until COMMIT, so a save and the daily scan never interleave. Returns its version. */
export async function lockRule(client: PoolClient, firmId: string, id: string): Promise<number | null> {
  const { rows } = await client.query<{ version: number }>(`SELECT version FROM firm_task_rules WHERE ca_firm_id = $1 AND id = $2 AND deleted_at IS NULL FOR UPDATE`, [firmId, id]);
  return rows[0]?.version ?? null;
}

export async function countRules(client: PoolClient, firmId: string): Promise<number> {
  const { rows } = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM firm_task_rules WHERE ca_firm_id = $1 AND deleted_at IS NULL`, [firmId]);
  return rows[0]!.n;
}

export interface RuleValues {
  title: string;
  notes: string | null;
  priority: string;
  frequency: string;
  dueDay: number;
  dueMonthOffset: number;
  leadDays: number;
  appliesTo: string;
  assignTo: string;
  assigneeId: string | null;
  active: boolean;
  coveredFrom: string;
}

const valuesOf = (v: RuleValues): unknown[] => [v.title, v.notes, v.priority, v.frequency, v.dueDay, v.dueMonthOffset, v.leadDays, v.appliesTo, v.assignTo, v.assigneeId, v.active, v.coveredFrom];

export async function insertRule(client: PoolClient, firmId: string, userId: string, v: RuleValues): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO firm_task_rules (ca_firm_id, created_by, title, notes, priority, frequency, due_day, due_month_offset, lead_days, applies_to, assign_to, assignee_id, active, covered_from)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
    [firmId, userId, ...valuesOf(v)],
  );
  return rows[0]!.id;
}

export async function updateRule(client: PoolClient, firmId: string, id: string, v: RuleValues): Promise<void> {
  await client.query(
    `UPDATE firm_task_rules
        SET title = $3, notes = $4, priority = $5, frequency = $6, due_day = $7, due_month_offset = $8, lead_days = $9, applies_to = $10,
            assign_to = $11, assignee_id = $12, active = $13, covered_from = $14, version = version + 1, updated_at = now()
      WHERE ca_firm_id = $1 AND id = $2`,
    [firmId, id, ...valuesOf(v)],
  );
}

export async function softDeleteRule(client: PoolClient, firmId: string, id: string): Promise<void> {
  await client.query(`UPDATE firm_task_rules SET deleted_at = now(), active = false, version = version + 1, updated_at = now() WHERE ca_firm_id = $1 AND id = $2`, [firmId, id]);
}

export async function replaceRuleClients(client: PoolClient, firmId: string, ruleId: string, companyIds: string[]): Promise<void> {
  await client.query(`DELETE FROM firm_task_rule_clients WHERE ca_firm_id = $1 AND rule_id = $2`, [firmId, ruleId]);
  if (companyIds.length > 0) {
    await client.query(`INSERT INTO firm_task_rule_clients (rule_id, ca_firm_id, company_id) SELECT $2, $1, x FROM unnest($3::uuid[]) AS x`, [firmId, ruleId, companyIds]);
  }
}

export async function setCoveredFrom(client: PoolClient, firmId: string, ruleId: string, day: string): Promise<void> {
  await client.query(`UPDATE firm_task_rules SET covered_from = $3 WHERE ca_firm_id = $1 AND id = $2 AND covered_from < $3::date`, [firmId, ruleId, day]);
}

/** Clients of the rule that do not have the task for this period yet (deleted ones count as having it). */
export async function clientsMissing(client: PoolClient, firmId: string, ruleId: string, periodStart: string): Promise<string[]> {
  const { rows } = await client.query<{ company_id: string }>(
    `SELECT t.company_id FROM firm_task_rules r CROSS JOIN LATERAL (SELECT e.company_id, c.name ${TARGETS}) t
      WHERE r.ca_firm_id = $1 AND r.id = $2
        AND NOT EXISTS (SELECT 1 FROM firm_tasks x WHERE x.rule_id = r.id AND x.company_id = t.company_id AND x.period_start = $3::date)
      ORDER BY t.name, t.company_id`,
    [firmId, ruleId, periodStart],
  );
  return rows.map((r) => r.company_id);
}

/** Call `lockNumbering` first. The unique key makes a repeat a no-op. Returns how many were created. */
export async function insertGenerated(client: PoolClient, firmId: string, rule: RuleRow, o: TaskOccurrence, targets: { companyId: string; assigneeId: string | null }[]): Promise<number> {
  const { rowCount } = await client.query(
    `INSERT INTO firm_tasks (ca_firm_id, seq, company_id, title, notes, priority, due_on, assignee_id, rule_id, period_frequency, period_start, created_by)
     SELECT $1::uuid, (SELECT COALESCE(MAX(seq), 0) FROM firm_tasks WHERE ca_firm_id = $1::uuid) + x.n, x.company_id, $2, $3, $4, $5::date, x.assignee_id, $6::uuid, $7, $8::date, $9::uuid
       FROM unnest($10::uuid[], $11::uuid[]) WITH ORDINALITY AS x(company_id, assignee_id, n)
     ON CONFLICT (rule_id, company_id, period_start) DO NOTHING`,
    [firmId, rule.title, rule.notes, rule.priority, o.dueOn, rule.id, rule.frequency, o.periodStart, rule.createdBy, targets.map((t) => t.companyId), targets.map((t) => t.assigneeId)],
  );
  return rowCount ?? 0;
}

/** Platform scope only (the daily scan): firms that have repeating work switched on. */
export async function firmsWithActiveRules(client: PoolClient): Promise<string[]> {
  const { rows } = await client.query<{ id: string }>(`SELECT DISTINCT ca_firm_id AS id FROM firm_task_rules WHERE active AND deleted_at IS NULL ORDER BY 1`);
  return rows.map((r) => r.id);
}
