import type { PoolClient } from 'pg';

import type { ReviewRoute } from './review.types.js';

/** M20 — SQL only for `approval_rules` and `approval_rule_steps`; every statement is scoped by `company_id` on top of RLS. */
export interface ApprovalRuleRow {
  id: string;
  name: string;
  route: ReviewRoute;
  documentType: string | null;
  minAmount: string;
  maxAmount: string | null;
  isActive: boolean;
  version: number;
  steps: { level: number; roleId: string }[];
}

export type ApprovalRuleInput = Omit<ApprovalRuleRow, 'id' | 'version' | 'steps'> & { roleIds: string[] };

interface RuleDbRow {
  id: string;
  name: string;
  route: ReviewRoute;
  document_type: string | null;
  min_amount: string;
  max_amount: string | null;
  is_active: boolean;
  version: number;
  steps: { level: number; roleId: string }[];
}

const SELECT = `SELECT r.id, r.name, r.route, r.document_type, r.min_amount::text AS min_amount, r.max_amount::text AS max_amount, r.is_active, r.version,
  (SELECT COALESCE(jsonb_agg(jsonb_build_object('level', s.level, 'roleId', s.role_id) ORDER BY s.level), '[]'::jsonb)
     FROM approval_rule_steps s WHERE s.company_id = r.company_id AND s.rule_id = r.id) AS steps
  FROM approval_rules r`;

const toRule = (r: RuleDbRow): ApprovalRuleRow => ({
  id: r.id,
  name: r.name,
  route: r.route,
  documentType: r.document_type,
  minAmount: r.min_amount,
  maxAmount: r.max_amount,
  isActive: r.is_active,
  version: r.version,
  steps: r.steps,
});

export async function listRules(client: PoolClient, companyId: string): Promise<ApprovalRuleRow[]> {
  const { rows } = await client.query<RuleDbRow>(
    `${SELECT} WHERE r.company_id = $1 ORDER BY r.is_active DESC, r.route, r.document_type NULLS LAST, r.min_amount, r.name, r.id`,
    [companyId],
  );
  return rows.map(toRule);
}

/** Rules with a level for this role, and documents still waiting on a chain that names it (`null` = every document type). */
export async function listNeedingRole(client: PoolClient, companyId: string, roleId: string): Promise<{ ruleName: string; documentType: string | null }[]> {
  const { rows } = await client.query<{ name: string; document_type: string | null }>(
    `SELECT r.name, r.document_type FROM approval_rules r
      WHERE r.company_id = $1 AND EXISTS (SELECT 1 FROM approval_rule_steps s WHERE s.company_id = r.company_id AND s.rule_id = r.id AND s.role_id = $2)
     UNION
     SELECT COALESCE(i.approval_rule_name, ''), i.document_type::text FROM review_items i
      WHERE i.company_id = $1 AND i.state = 'submitted' AND i.approval_chain @> jsonb_build_array(jsonb_build_object('roleId', $2::text))
     ORDER BY 1`,
    [companyId, roleId],
  );
  return rows.map((r) => ({ ruleName: r.name, documentType: r.document_type }));
}

export async function findRule(client: PoolClient, companyId: string, id: string, lock = false): Promise<ApprovalRuleRow | null> {
  const { rows } = await client.query<RuleDbRow>(`${SELECT} WHERE r.company_id = $1 AND r.id = $2 ${lock ? 'FOR UPDATE OF r' : ''}`, [companyId, id]);
  return rows[0] ? toRule(rows[0]) : null;
}

/**
 * The one rule that applies: a rule for this exact type beats an "every type" rule, then the band that starts highest,
 * then the longest chain, then the oldest. The band is `min <= amount < max`.
 */
export async function matchRule(
  client: PoolClient,
  companyId: string,
  q: { route: ReviewRoute; documentType: string; amount: string },
): Promise<ApprovalRuleRow | null> {
  const { rows } = await client.query<RuleDbRow>(
    `${SELECT}
      WHERE r.company_id = $1 AND r.is_active AND r.route = $2 AND (r.document_type = $3 OR r.document_type IS NULL)
        AND r.min_amount <= $4::numeric AND (r.max_amount IS NULL OR $4::numeric < r.max_amount)
      ORDER BY (r.document_type IS NULL), r.min_amount DESC,
               (SELECT count(*) FROM approval_rule_steps s WHERE s.company_id = r.company_id AND s.rule_id = r.id) DESC, r.created_at, r.id
      LIMIT 1`,
    [companyId, q.route, q.documentType, q.amount],
  );
  return rows[0] ? toRule(rows[0]) : null;
}

async function insertSteps(client: PoolClient, companyId: string, ruleId: string, roleIds: string[]): Promise<void> {
  await client.query(
    `INSERT INTO approval_rule_steps (company_id, rule_id, level, role_id)
     SELECT $1, $2, t.level, t.role_id FROM unnest($3::uuid[]) WITH ORDINALITY AS t(role_id, level)`,
    [companyId, ruleId, roleIds],
  );
}

export async function insertRule(client: PoolClient, companyId: string, userId: string, i: ApprovalRuleInput): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO approval_rules (company_id, name, route, document_type, min_amount, max_amount, is_active, created_by, updated_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8) RETURNING id`,
    [companyId, i.name, i.route, i.documentType, i.minAmount, i.maxAmount, i.isActive, userId],
  );
  await insertSteps(client, companyId, rows[0]!.id, i.roleIds);
  return rows[0]!.id;
}

export async function updateRule(client: PoolClient, companyId: string, id: string, userId: string, i: ApprovalRuleInput): Promise<void> {
  await client.query(
    `UPDATE approval_rules SET name = $3, route = $4, document_type = $5, min_amount = $6, max_amount = $7, is_active = $8,
            version = version + 1, updated_by = $9, updated_at = now()
      WHERE company_id = $1 AND id = $2`,
    [companyId, id, i.name, i.route, i.documentType, i.minAmount, i.maxAmount, i.isActive, userId],
  );
  await client.query('DELETE FROM approval_rule_steps WHERE company_id = $1 AND rule_id = $2', [companyId, id]);
  await insertSteps(client, companyId, id, i.roleIds);
}

export async function deleteRule(client: PoolClient, companyId: string, id: string): Promise<void> {
  await client.query('DELETE FROM approval_rules WHERE company_id = $1 AND id = $2', [companyId, id]);
}
