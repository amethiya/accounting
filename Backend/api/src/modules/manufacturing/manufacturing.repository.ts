import type { ProductionMoveKind, ProductionReportQuery, RecordListQuery, WorkOrderListQuery, WorkOrderStatus } from '@books/shared';

import type { RecipeMaterial } from './manufacturing.rules.js';
import { likeTerm, many, one, pageQuery, type ModuleCtx } from '../../common/module-kit.js';

/** Manufacturing data access. Every query filters `company_id`. */
type Db = Pick<ModuleCtx, 'client' | 'companyId'>;
const q4 = (sql: string, as: string) => `trim_scale(${sql})::text AS "${as}"`;

// ------------------------------------------------------------------ recipes

export interface RecipeRecord {
  id: string;
  itemId: string;
  itemName: string;
  unit: string;
  makes: string;
  extraCost: string;
  active: boolean;
  notes: string | null;
  version: number;
  lines: Array<RecipeMaterial & { id: string; itemName: string; unit: string }>;
}
const RECIPE = `SELECT r.id, r.item_id AS "itemId", i.name AS "itemName", i.unit, ${q4('r.makes', 'makes')}, r.extra_cost::text AS "extraCost", r.active, r.notes, r.version, count(*) OVER () AS total_rows,
    (SELECT jsonb_agg(jsonb_build_object('id', l.id, 'itemId', l.item_id, 'itemName', m.name, 'unit', m.unit, 'quantity', trim_scale(l.quantity)::text, 'wastePercent', trim_scale(l.waste_percent)::text) ORDER BY l.line_no)
       FROM recipe_lines l JOIN items m ON m.company_id = l.company_id AND m.id = l.item_id WHERE l.company_id = r.company_id AND l.recipe_id = r.id) AS lines
  FROM recipes r JOIN items i ON i.company_id = r.company_id AND i.id = r.item_id WHERE r.company_id = $1`;
export const listRecipes = (db: Db, q: RecordListQuery) =>
  pageQuery<RecipeRecord, RecipeRecord>(db, q, `${RECIPE} AND ($2::text IS NULL OR i.name ILIKE $2) ORDER BY r.active DESC, i.name, r.id`, [db.companyId, likeTerm(q.search)], (r) => r);
export const findRecipe = (db: Db, id: string) => one<RecipeRecord>(db, `${RECIPE} AND r.id = $2`, [db.companyId, id]);
export const activeRecipes = (db: Db) => many<RecipeRecord>(db, `${RECIPE} AND r.active`, [db.companyId]);
export const removeRecipeLines = (db: Db, id: string) => many(db, `DELETE FROM recipe_lines WHERE company_id = $1 AND recipe_id = $2`, [db.companyId, id]);

// ------------------------------------------------------------------ work orders

export interface WorkOrderRecord {
  id: string;
  code: string;
  recipeId: string;
  itemId: string;
  itemName: string;
  unit: string;
  quantity: string;
  made: string;
  scrapped: string;
  extraCost: string;
  dueOn: string | null;
  late: boolean;
  fromGodownId: string | null;
  toGodownId: string | null;
  status: WorkOrderStatus;
  notes: string | null;
  cancelReason: string | null;
  version: number;
}
const ORDER = `SELECT w.id, w.code, w.recipe_id AS "recipeId", w.item_id AS "itemId", i.name AS "itemName", i.unit, ${q4('w.quantity', 'quantity')}, ${q4('d.made', 'made')}, ${q4('d.scrapped', 'scrapped')},
    w.extra_cost::text AS "extraCost", w.due_on::text AS "dueOn", COALESCE(w.status IN ('planned', 'in_progress') AND w.due_on < $2::date, false) AS late, w.from_godown_id AS "fromGodownId", w.to_godown_id AS "toGodownId",
    w.status, w.notes, w.cancel_reason AS "cancelReason", w.version, count(*) OVER () AS total_rows
  FROM work_orders w JOIN items i ON i.company_id = w.company_id AND i.id = w.item_id,
    LATERAL (SELECT COALESCE(sum(m.scrapped), 0) AS scrapped, COALESCE(sum(l.quantity), 0) AS made FROM production_moves m
      LEFT JOIN production_move_lines l ON l.company_id = m.company_id AND l.move_id = m.id AND NOT l.byproduct
      WHERE m.company_id = w.company_id AND m.work_order_id = w.id AND m.kind = 'finish' AND m.voided_at IS NULL) d
 WHERE w.company_id = $1`;
export const listOrders = (db: Db, q: WorkOrderListQuery, today: string) =>
  pageQuery<WorkOrderRecord, WorkOrderRecord>(
    db,
    q,
    `${ORDER} AND ($3 = 'all' OR w.status = $3 OR ($3 = 'open' AND w.status IN ('planned', 'in_progress'))) AND ($4::text IS NULL OR w.code ILIKE $4 OR i.name ILIKE $4) ORDER BY w.due_on NULLS LAST, w.code DESC`,
    [db.companyId, today, q.status, likeTerm(q.search)],
    (r) => r,
  );
export const findOrder = (db: Db, id: string, today: string) => one<WorkOrderRecord>(db, `${ORDER} AND w.id = $3`, [db.companyId, today, id]);
export const lockOrder = (db: Db, id: string) => one(db, `SELECT id FROM work_orders WHERE company_id = $1 AND id = $2 FOR UPDATE`, [db.companyId, id]);
export const removeOrderMaterials = (db: Db, id: string) => many(db, `DELETE FROM work_order_materials WHERE company_id = $1 AND work_order_id = $2`, [db.companyId, id]);

export interface MaterialRecord {
  itemId: string;
  itemName: string;
  unit: string;
  planned: string;
  used: string;
  /** Cost of what was used, each step rounded as it was taken. */
  cost: string;
}
/** Everything planned or used on an order, less what was put back. */
export const listMaterials = (db: Db, orderId: string) =>
  many<MaterialRecord>(
    db,
    `SELECT i.id AS "itemId", i.name AS "itemName", i.unit, ${q4('COALESCE(p.quantity, 0)', 'planned')}, ${q4('COALESCE(u.used, 0)', 'used')}, COALESCE(u.cost, 0)::numeric(18,2)::text AS cost
       FROM (SELECT item_id, quantity, line_no FROM work_order_materials WHERE company_id = $1 AND work_order_id = $2) p
       FULL JOIN (SELECT l.item_id, sum(CASE m.kind WHEN 'issue' THEN l.quantity ELSE -l.quantity END) AS used, sum(CASE m.kind WHEN 'issue' THEN 1 ELSE -1 END * round(l.quantity * l.unit_cost, 2)) AS cost
          FROM production_moves m JOIN production_move_lines l ON l.company_id = m.company_id AND l.move_id = m.id
         WHERE m.company_id = $1 AND m.work_order_id = $2 AND m.kind IN ('issue', 'return') AND m.voided_at IS NULL GROUP BY l.item_id) u ON u.item_id = p.item_id
       JOIN items i ON i.company_id = $1 AND i.id = COALESCE(p.item_id, u.item_id) ORDER BY p.line_no NULLS LAST, i.name`,
    [db.companyId, orderId],
  );

export interface MoveRecord {
  id: string;
  workOrderId: string;
  stepNo: number;
  kind: ProductionMoveKind;
  date: string;
  note: string | null;
  scrapped: string;
  extraCost: string;
  absorbed: string;
  lines: Array<{ itemId: string; itemName: string; unit: string; quantity: string; unitCost: string }>;
}
const MOVE = `SELECT m.id, m.work_order_id AS "workOrderId", m.step_no AS "stepNo", m.kind, m.moved_on::text AS date, m.note, ${q4('m.scrapped', 'scrapped')}, m.extra_cost::text AS "extraCost", m.absorbed::text AS absorbed,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('itemId', l.item_id, 'itemName', i.name, 'unit', i.unit, 'quantity', trim_scale(l.quantity)::text, 'unitCost', l.unit_cost::text) ORDER BY l.byproduct, i.name)
       FROM production_move_lines l JOIN items i ON i.company_id = l.company_id AND i.id = l.item_id WHERE l.company_id = m.company_id AND l.move_id = m.id), '[]') AS lines
  FROM production_moves m WHERE m.company_id = $1 AND m.voided_at IS NULL`;
/** Steps that stand, newest first. */
export const listMoves = (db: Db, orderId: string) => many<MoveRecord>(db, `${MOVE} AND m.work_order_id = $2 ORDER BY m.step_no DESC`, [db.companyId, orderId]);
export const findMove = (db: Db, id: string) => one<MoveRecord>(db, `${MOVE} AND m.id = $2`, [db.companyId, id]);
export const nextStep = async (db: Db, orderId: string): Promise<number> =>
  (await one<{ n: number }>(db, `SELECT COALESCE(max(step_no), 0) + 1 AS n FROM production_moves WHERE company_id = $1 AND work_order_id = $2`, [db.companyId, orderId]))!.n;
export async function moveNumbers(client: ModuleCtx['client'], companyId: string, ids: string[]): Promise<Map<string, string>> {
  const rows = await many<{ id: string; code: string }>({ client }, `SELECT m.id, w.code FROM production_moves m JOIN work_orders w ON w.company_id = m.company_id AND w.id = m.work_order_id WHERE m.company_id = $1 AND m.id = ANY($2::uuid[])`, [companyId, ids]);
  return new Map(rows.map((r) => [r.id, r.code]));
}

// ------------------------------------------------------------------ report

export const madeBetween = (db: Db, q: ProductionReportQuery) =>
  many<{ itemId: string; itemName: string; unit: string; quantity: string; scrapped: string; cost: string }>(
    db,
    `SELECT w.item_id AS "itemId", i.name AS "itemName", i.unit, ${q4('COALESCE(sum(l.quantity), 0)', 'quantity')}, ${q4('sum(m.scrapped)', 'scrapped')}, COALESCE(sum(round(l.quantity * l.unit_cost, 2)), 0)::numeric(18,2)::text AS cost
       FROM production_moves m JOIN work_orders w ON w.company_id = m.company_id AND w.id = m.work_order_id JOIN items i ON i.company_id = w.company_id AND i.id = w.item_id
       LEFT JOIN production_move_lines l ON l.company_id = m.company_id AND l.move_id = m.id AND NOT l.byproduct
      WHERE m.company_id = $1 AND m.kind = 'finish' AND m.voided_at IS NULL AND m.moved_on BETWEEN $2 AND $3 GROUP BY w.item_id, i.name, i.unit ORDER BY i.name`,
    [db.companyId, q.from, q.to],
  );
/** Per material, over orders whose last step falls in the period: the recipe's need for the units processed, and what was used. */
export const usedBetween = (db: Db, q: ProductionReportQuery) =>
  many<{ itemId: string; itemName: string; unit: string; planned: string; used: string; extra: string; extraCost: string }>(
    db,
    `WITH done AS (SELECT w.id, w.quantity, max(m.moved_on) AS ended, COALESCE(sum(m.scrapped) FILTER (WHERE m.kind = 'finish'), 0)
          + COALESCE(sum((SELECT sum(l.quantity) FROM production_move_lines l WHERE l.company_id = m.company_id AND l.move_id = m.id AND NOT l.byproduct)) FILTER (WHERE m.kind = 'finish'), 0) AS processed
        FROM work_orders w JOIN production_moves m ON m.company_id = w.company_id AND m.work_order_id = w.id AND m.voided_at IS NULL WHERE w.company_id = $1 AND w.status = 'done' GROUP BY w.id, w.quantity),
      rows AS (SELECT p.item_id, round(p.quantity * d.processed / d.quantity, 4) AS planned, 0 AS used, 0 AS cost FROM done d JOIN work_order_materials p ON p.company_id = $1 AND p.work_order_id = d.id WHERE d.ended BETWEEN $2 AND $3
        UNION ALL SELECT l.item_id, 0, CASE m.kind WHEN 'issue' THEN l.quantity ELSE -l.quantity END, CASE m.kind WHEN 'issue' THEN 1 ELSE -1 END * round(l.quantity * l.unit_cost, 2)
          FROM done d JOIN production_moves m ON m.company_id = $1 AND m.work_order_id = d.id AND m.kind IN ('issue', 'return') AND m.voided_at IS NULL JOIN production_move_lines l ON l.company_id = m.company_id AND l.move_id = m.id
         WHERE d.ended BETWEEN $2 AND $3)
     SELECT r.item_id AS "itemId", i.name AS "itemName", i.unit, ${q4('sum(r.planned)', 'planned')}, ${q4('sum(r.used)', 'used')}, ${q4('sum(r.used) - sum(r.planned)', 'extra')},
         COALESCE(round((sum(r.used) - sum(r.planned)) * sum(r.cost) / NULLIF(sum(r.used), 0), 2), 0)::numeric(18,2)::text AS "extraCost"
       FROM rows r JOIN items i ON i.company_id = $1 AND i.id = r.item_id GROUP BY r.item_id, i.name, i.unit ORDER BY i.name`,
    [db.companyId, q.from, q.to],
  );
export const costInProgress = async (db: Db): Promise<string> =>
  (await one<{ v: string }>(
    db,
    `SELECT COALESCE(sum(COALESCE((SELECT sum(CASE m.kind WHEN 'issue' THEN 1 WHEN 'return' THEN -1 ELSE 0 END * round(l.quantity * l.unit_cost, 2)) FROM production_move_lines l WHERE l.company_id = m.company_id AND l.move_id = m.id), 0) - m.absorbed), 0)::numeric(18,2)::text AS v
       FROM production_moves m JOIN work_orders w ON w.company_id = m.company_id AND w.id = m.work_order_id AND w.status = 'in_progress' WHERE m.company_id = $1 AND m.voided_at IS NULL`,
    [db.companyId],
  ))!.v;
