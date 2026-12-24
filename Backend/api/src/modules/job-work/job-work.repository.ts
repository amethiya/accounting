import type { ItemTracking, JobMoveKind, JobOrderListQuery, JobRegisterQuery, JobSide, JobStatus, LotPickView } from '@books/shared';

import { likeTerm, many, one, pageQuery, type ModuleCtx } from '../../common/module-kit.js';

/** Job work data access. Every query filters `company_id`. */
type Db = Pick<ModuleCtx, 'client' | 'companyId'>;
const q4 = (sql: string, as: string) => `trim_scale(${sql})::text AS "${as}"`;

// ------------------------------------------------------------------ orders

export interface OrderRecord {
  id: string;
  code: string;
  side: JobSide;
  partyId: string;
  partyName: string;
  itemId: string;
  itemName: string;
  unit: string;
  tracking: ItemTracking;
  tracksExpiry: boolean;
  quantity: string;
  rate: string;
  finished: string;
  delivered: string;
  status: JobStatus;
  dueOn: string | null;
  late: boolean;
  fromGodownId: string | null;
  toGodownId: string | null;
  notes: string | null;
  cancelReason: string | null;
  version: number;
}
/** $1 company, $2 today. */
const ORDER = `SELECT o.id, o.code, o.side, o.party_id AS "partyId", p.name AS "partyName", o.item_id AS "itemId", i.name AS "itemName", i.unit, i.tracking, i.tracks_expiry AS "tracksExpiry",
    ${q4('o.quantity', 'quantity')}, o.rate::text AS rate, ${q4('d.finished', 'finished')}, ${q4('d.delivered', 'delivered')}, o.status, o.due_on::text AS "dueOn",
    COALESCE(o.status IN ('planned', 'in_progress') AND o.due_on < $2::date, false) AS late,
    o.from_godown_id AS "fromGodownId", o.to_godown_id AS "toGodownId", o.notes, o.cancel_reason AS "cancelReason", o.version, count(*) OVER () AS total_rows
  FROM job_orders o JOIN parties p ON p.company_id = o.company_id AND p.id = o.party_id JOIN items i ON i.company_id = o.company_id AND i.id = o.item_id,
    LATERAL (SELECT COALESCE(sum(l.quantity) FILTER (WHERE m.kind = 'finish'), 0) AS finished, COALESCE(sum(l.quantity) FILTER (WHERE m.kind = 'deliver'), 0) AS delivered
      FROM job_moves m JOIN job_move_lines l ON l.company_id = m.company_id AND l.move_id = m.id AND l.role = 'product'
      WHERE m.company_id = o.company_id AND m.job_order_id = o.id AND m.voided_at IS NULL) d
 WHERE o.company_id = $1`;
export const listOrders = (db: Db, q: JobOrderListQuery, today: string) =>
  pageQuery<OrderRecord, OrderRecord>(
    db,
    q,
    `${ORDER} AND ($3 = 'all' OR o.side = $3) AND ($4 = 'all' OR o.status = $4 OR ($4 = 'open' AND o.status IN ('planned', 'in_progress')))
       AND ($5::text IS NULL OR o.code ILIKE $5 OR i.name ILIKE $5 OR p.name ILIKE $5) ORDER BY o.due_on NULLS LAST, o.code DESC`,
    [db.companyId, today, q.side, q.status, likeTerm(q.search)],
    (r) => r,
  );
export const findOrder = (db: Db, id: string, today: string) => one<OrderRecord>(db, `${ORDER} AND o.id = $3`, [db.companyId, today, id]);
export const lockOrder = (db: Db, id: string) => one(db, `SELECT id FROM job_orders WHERE company_id = $1 AND id = $2 FOR UPDATE`, [db.companyId, id]);
export const removeMaterials = (db: Db, id: string) => many(db, `DELETE FROM job_order_materials WHERE company_id = $1 AND job_order_id = $2`, [db.companyId, id]);

export interface MaterialRecord {
  itemId: string;
  itemName: string;
  unit: string;
  tracking: ItemTracking;
  planned: string;
  given: string;
  used: string;
  lost: string;
  returned: string;
  /** Given and not accounted for yet. */
  out: string;
}
/** Everything planned or given on an order, and what became of it. */
export const listMaterials = (db: Db, orderId: string) =>
  many<MaterialRecord>(
    db,
    `SELECT i.id AS "itemId", i.name AS "itemName", i.unit, i.tracking, ${q4('COALESCE(p.quantity, 0)', 'planned')}, ${q4('COALESCE(g.given, 0)', 'given')}, ${q4('COALESCE(g.used, 0)', 'used')},
        ${q4('COALESCE(g.lost, 0)', 'lost')}, ${q4('COALESCE(g.returned, 0)', 'returned')}, ${q4('COALESCE(g.given - g.used - g.lost - g.returned, 0)', 'out')}
       FROM (SELECT item_id, quantity, line_no FROM job_order_materials WHERE company_id = $1 AND job_order_id = $2) p
       FULL JOIN (SELECT l.item_id, COALESCE(sum(l.quantity) FILTER (WHERE m.kind = 'material'), 0) AS given, COALESCE(sum(l.quantity) FILTER (WHERE m.kind = 'finish'), 0) AS used,
            COALESCE(sum(l.lost), 0) AS lost, COALESCE(sum(l.quantity) FILTER (WHERE m.kind = 'return'), 0) AS returned
          FROM job_moves m JOIN job_move_lines l ON l.company_id = m.company_id AND l.move_id = m.id AND l.role = 'material'
         WHERE m.company_id = $1 AND m.job_order_id = $2 AND m.voided_at IS NULL GROUP BY l.item_id) g ON g.item_id = p.item_id
       JOIN items i ON i.company_id = $1 AND i.id = COALESCE(p.item_id, g.item_id) ORDER BY p.line_no NULLS LAST, i.name`,
    [db.companyId, orderId],
  );

// ------------------------------------------------------------------ steps

export type LineRole = 'material' | 'product' | 'own';
export interface MoveRecord {
  id: string;
  orderId: string;
  kind: JobMoveKind;
  date: string;
  challanNumber: string | null;
  reference: string | null;
  note: string | null;
  charge: string;
  lines: Array<{ role: LineRole; itemId: string; itemName: string; hsnCode: string | null; unit: string; quantity: string; lost: string; unitCost: string; lots: LotPickView[] }>;
}
const MOVE = `SELECT m.id, m.job_order_id AS "orderId", m.kind, m.moved_on::text AS date, m.challan_number AS "challanNumber", m.reference, m.note, m.charge::text AS charge,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('role', l.role, 'itemId', l.item_id, 'itemName', i.name, 'hsnCode', i.hsn_code, 'unit', i.unit, 'quantity', trim_scale(l.quantity)::text,
        'lost', trim_scale(l.lost)::text, 'unitCost', l.unit_cost::text, 'lots', l.lots) ORDER BY l.line_no)
       FROM job_move_lines l JOIN items i ON i.company_id = l.company_id AND i.id = l.item_id WHERE l.company_id = m.company_id AND l.move_id = m.id), '[]') AS lines
  FROM job_moves m WHERE m.company_id = $1 AND m.voided_at IS NULL`;
/** Steps that stand, newest first. */
export const listMoves = (db: Db, orderId: string) => many<MoveRecord>(db, `${MOVE} AND m.job_order_id = $2 ORDER BY m.step_no DESC`, [db.companyId, orderId]);
export const findMove = (db: Db, id: string) => one<MoveRecord>(db, `${MOVE} AND m.id = $2`, [db.companyId, id]);
export const nextStep = async (db: Db, orderId: string): Promise<number> =>
  (await one<{ n: number }>(db, `SELECT COALESCE(max(step_no), 0) + 1 AS n FROM job_moves WHERE company_id = $1 AND job_order_id = $2`, [db.companyId, orderId]))!.n;
/** The batches that really moved, once stock has chosen them. */
export const setLineLots = (db: Db, lineId: string, lots: LotPickView[]) => many(db, `UPDATE job_move_lines SET lots = $3 WHERE company_id = $1 AND id = $2`, [db.companyId, lineId, JSON.stringify(lots)]);

const lookup = async (client: ModuleCtx['client'], companyId: string, ids: string[], column: string): Promise<Map<string, string>> => {
  const rows = await many<{ id: string; label: string }>(
    { client },
    `SELECT m.id, ${column} AS label FROM job_moves m JOIN job_orders o ON o.company_id = m.company_id AND o.id = m.job_order_id JOIN parties p ON p.company_id = o.company_id AND p.id = o.party_id
      WHERE m.company_id = $1 AND m.id = ANY($2::uuid[])`,
    [companyId, ids],
  );
  return new Map(rows.map((r) => [r.id, r.label]));
};
export const moveNumbers = (client: ModuleCtx['client'], companyId: string, ids: string[]) => lookup(client, companyId, ids, 'o.code');
export const moveParties = (client: ModuleCtx['client'], companyId: string, ids: string[]) => lookup(client, companyId, ids, 'p.name');

// ------------------------------------------------------------------ reports

export interface OutRecord {
  orderId: string;
  code: string;
  partyId: string;
  partyName: string;
  itemId: string;
  itemName: string;
  unit: string;
  quantity: string;
  since: string;
  value: string;
}
/** Material given and not accounted for, per order and item. The first goods given are the first taken as settled. */
export const stillOut = (db: Db, side: JobSide) =>
  many<OutRecord>(
    db,
    `WITH moved AS (SELECT m.job_order_id, m.kind, m.step_no, m.moved_on, l.item_id, l.quantity, l.lost, l.unit_cost
          FROM job_moves m JOIN job_orders o ON o.company_id = m.company_id AND o.id = m.job_order_id AND o.side = $2 JOIN job_move_lines l ON l.company_id = m.company_id AND l.move_id = m.id AND l.role = 'material'
         WHERE m.company_id = $1 AND m.voided_at IS NULL),
       given AS (SELECT *, sum(quantity) OVER (PARTITION BY job_order_id, item_id ORDER BY step_no) AS running FROM moved WHERE kind = 'material'),
       settled AS (SELECT job_order_id, item_id, sum(quantity + lost) AS quantity FROM moved WHERE kind <> 'material' GROUP BY job_order_id, item_id)
     SELECT o.id AS "orderId", o.code, p.id AS "partyId", p.name AS "partyName", i.id AS "itemId", i.name AS "itemName", i.unit, ${q4('sum(g.quantity) - COALESCE(max(s.quantity), 0)', 'quantity')},
         min(g.moved_on) FILTER (WHERE g.running > COALESCE(s.quantity, 0))::text AS since,
         round((sum(g.quantity) - COALESCE(max(s.quantity), 0)) * sum(g.quantity * g.unit_cost) / sum(g.quantity), 2)::text AS value
       FROM given g LEFT JOIN settled s ON s.job_order_id = g.job_order_id AND s.item_id = g.item_id
       JOIN job_orders o ON o.company_id = $1 AND o.id = g.job_order_id JOIN parties p ON p.company_id = $1 AND p.id = o.party_id JOIN items i ON i.company_id = $1 AND i.id = g.item_id
      GROUP BY o.id, o.code, p.id, p.name, i.id, i.name, i.unit HAVING sum(g.quantity) > COALESCE(max(s.quantity), 0) ORDER BY since, o.code, i.name`,
    [db.companyId, side],
  );

export interface RegisterRecord {
  id: string;
  date: string;
  kind: JobMoveKind;
  role: LineRole;
  challanNumber: string | null;
  reference: string | null;
  orderId: string;
  code: string;
  partyId: string;
  partyName: string;
  itemId: string;
  itemName: string;
  unit: string;
  quantity: string;
  lost: string;
}
export const register = (db: Db, q: JobRegisterQuery) =>
  many<RegisterRecord>(
    db,
    `SELECT l.id, m.moved_on::text AS date, m.kind, l.role, m.challan_number AS "challanNumber", m.reference, o.id AS "orderId", o.code, p.id AS "partyId", p.name AS "partyName", i.id AS "itemId", i.name AS "itemName", i.unit,
         ${q4('l.quantity', 'quantity')}, ${q4('l.lost', 'lost')}
       FROM job_moves m JOIN job_orders o ON o.company_id = m.company_id AND o.id = m.job_order_id JOIN parties p ON p.company_id = o.company_id AND p.id = o.party_id
       JOIN job_move_lines l ON l.company_id = m.company_id AND l.move_id = m.id JOIN items i ON i.company_id = l.company_id AND i.id = l.item_id
      WHERE m.company_id = $1 AND o.side = $2 AND m.voided_at IS NULL AND m.moved_on BETWEEN $3 AND $4 ORDER BY m.moved_on, o.code, m.step_no, l.line_no`,
    [db.companyId, q.side, q.from, q.to],
  );
