import type { LeadFollowUpView, LeadActivityView, LeadBoard, LeadItemInput, LeadListQuery, LeadReport, LeadSource, LeadStageKind, LeadStageView, LeadView, Paginated } from '@books/shared';

import { isoTime, likeTerm, many, one, pageQuery, type ModuleCtx } from '../../common/module-kit.js';

/** Lead data access. Every query filters `company_id`. User, item and party names are read for display only. */
type Db = Pick<ModuleCtx, 'client' | 'companyId'>;

// ------------------------------------------------------------------ stages

const DEFAULT_STAGES: [string, LeadStageKind][] = [
  ['New', 'open'],
  ['Contacted', 'open'],
  ['Qualified', 'open'],
  ['Proposal sent', 'open'],
  ['Won', 'won'],
  ['Lost', 'lost'],
];
/** A company starts with the usual steps the first time it opens its leads. */
export async function ensureStages(db: Db): Promise<void> {
  await db.client.query(
    `INSERT INTO lead_stages (company_id, name, kind, position)
     SELECT $1::uuid, s.name, s.kind, s.position FROM unnest($2::text[], $3::text[]) WITH ORDINALITY AS s(name, kind, position)
      WHERE NOT EXISTS (SELECT 1 FROM lead_stages WHERE company_id = $1::uuid) ON CONFLICT DO NOTHING`,
    [db.companyId, DEFAULT_STAGES.map(([name]) => name), DEFAULT_STAGES.map(([, kind]) => kind)],
  );
}
export const listStages = (db: Db) =>
  many<LeadStageView>(
    db,
    `SELECT s.id, s.name, s.kind, s.position, s.active, s.version, (SELECT count(*)::int FROM leads l WHERE l.company_id = s.company_id AND l.stage_id = s.id) AS "leadCount"
       FROM lead_stages s WHERE s.company_id = $1 ORDER BY CASE s.kind WHEN 'open' THEN 0 WHEN 'won' THEN 1 ELSE 2 END, s.position, s.name`,
    [db.companyId],
  );

// ------------------------------------------------------------------ leads

interface LeadRow {
  id: string;
  code: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  city: string | null;
  source: LeadSource;
  stageId: string;
  stageName: string;
  stageKind: LeadStageKind;
  ownerId: string | null;
  ownerName: string | null;
  expectedValue: string;
  expectedOn: string | null;
  nextFollowUp: string | null;
  notes: string | null;
  lostReason: string | null;
  customerId: string | null;
  customerName: string | null;
  quotationId: string | null;
  createdAt: Date;
  version: number;
}
const COLUMNS = `l.id, l.code, l.name, l.contact_name AS "contactName", l.phone, l.email, l.city, l.source, l.stage_id AS "stageId", s.name AS "stageName", s.kind AS "stageKind", l.owner_id AS "ownerId",
  u.full_name AS "ownerName", l.expected_value::text AS "expectedValue", l.expected_on::text AS "expectedOn", f.next::text AS "nextFollowUp", l.notes, l.lost_reason AS "lostReason", l.customer_id AS "customerId",
  p.name AS "customerName", l.quotation_id AS "quotationId", l.created_at AS "createdAt", l.version`;
const FROM = `FROM leads l JOIN lead_stages s ON s.company_id = l.company_id AND s.id = l.stage_id LEFT JOIN users u ON u.id = l.owner_id LEFT JOIN parties p ON p.company_id = l.company_id AND p.id = l.customer_id,
  LATERAL (SELECT min(a.due_on) AS next FROM lead_activities a WHERE a.company_id = l.company_id AND a.lead_id = l.id AND a.due_on IS NOT NULL AND a.done_at IS NULL) f`;

const mapLead = (r: LeadRow): LeadView => ({
  id: r.id,
  code: r.code,
  name: r.name,
  contactName: r.contactName,
  phone: r.phone,
  source: r.source,
  stage: { id: r.stageId, name: r.stageName, kind: r.stageKind },
  owner: r.ownerId ? { id: r.ownerId, name: r.ownerName ?? '' } : null,
  expectedValue: r.expectedValue,
  expectedOn: r.expectedOn,
  nextFollowUp: r.nextFollowUp,
  createdAt: isoTime(r.createdAt),
  version: r.version,
});
export type LeadRecord = LeadView & Pick<LeadRow, 'email' | 'city' | 'notes' | 'lostReason' | 'quotationId'> & { customer: { id: string; name: string } | null };

export function listLeads(db: Db, q: LeadListQuery, userId: string): Promise<Paginated<LeadView>> {
  return pageQuery<LeadRow, LeadView>(
    db,
    q,
    `SELECT ${COLUMNS}, count(*) OVER ()::text AS total_rows ${FROM}
      WHERE l.company_id = $1 AND ($2 = 'all' OR s.kind = $2) AND ($3::uuid IS NULL OR l.stage_id = $3::uuid) AND ($4::text IS NULL OR l.source = $4) AND ($5::uuid IS NULL OR l.owner_id = $5::uuid)
        AND ($6::text IS NULL OR l.name ILIKE $6 OR l.contact_name ILIKE $6 OR l.phone ILIKE $6 OR l.email ILIKE $6 OR l.code ILIKE $6)
      ORDER BY f.next ASC NULLS LAST, l.code DESC`,
    [db.companyId, q.status, q.stageId ?? null, q.source ?? null, q.mine ? userId : null, likeTerm(q.search)],
    mapLead,
  );
}
export async function findLead(db: Db, id: string): Promise<LeadRecord | null> {
  const r = await one<LeadRow>(db, `SELECT ${COLUMNS} ${FROM} WHERE l.company_id = $1 AND l.id = $2`, [db.companyId, id]);
  return r && { ...mapLead(r), email: r.email, city: r.city, notes: r.notes, lostReason: r.lostReason, quotationId: r.quotationId, customer: r.customerId ? { id: r.customerId, name: r.customerName ?? '' } : null };
}

/** The newest leads of every open stage, with the stage's whole value. */
export async function board(db: Db, stages: LeadStageView[], perStage: number): Promise<LeadBoard['columns']> {
  const rows = await many<LeadRow & { place: string; value: string }>(
    db,
    `SELECT * FROM (SELECT ${COLUMNS}, row_number() OVER w AS place, (sum(l.expected_value) OVER (PARTITION BY l.stage_id))::text AS value ${FROM} WHERE l.company_id = $1 AND s.kind = 'open'
       WINDOW w AS (PARTITION BY l.stage_id ORDER BY f.next ASC NULLS LAST, l.code DESC)) x WHERE place <= $2 ORDER BY place`,
    [db.companyId, perStage],
  );
  return stages.map((stage) => {
    const own = rows.filter((r) => r.stageId === stage.id);
    return { stage, value: own[0]?.value ?? '0.00', leads: own.map(mapLead) };
  });
}

export async function replaceItems(db: Db, leadId: string, items: LeadItemInput[]): Promise<void> {
  await db.client.query('DELETE FROM lead_items WHERE company_id = $1 AND lead_id = $2', [db.companyId, leadId]);
  if (items.length === 0) return;
  await db.client.query(
    `INSERT INTO lead_items (company_id, lead_id, line_no, item_id, quantity, rate)
     SELECT $1, $2, x.n, x.item, x.qty, x.rate FROM unnest($3::uuid[], $4::numeric[], $5::numeric[]) WITH ORDINALITY AS x(item, qty, rate, n)`,
    [db.companyId, leadId, items.map((i) => i.itemId), items.map((i) => i.quantity), items.map((i) => i.rate)],
  );
}
export interface LeadItemRow {
  itemId: string;
  name: string;
  code: string | null;
  unit: string;
  quantity: string;
  rate: string;
}
export const listItems = (db: Db, leadId: string) =>
  many<LeadItemRow>(
    db,
    `SELECT x.item_id AS "itemId", i.name, i.code, i.unit, trim_scale(x.quantity)::text AS quantity, trim_scale(x.rate)::text AS rate
       FROM lead_items x JOIN items i ON i.company_id = x.company_id AND i.id = x.item_id WHERE x.company_id = $1 AND x.lead_id = $2 ORDER BY x.line_no`,
    [db.companyId, leadId],
  );

const ACTIVITY = `a.id, a.kind, a.note, a.due_on::text AS "dueOn", a.done_at AS "doneAt", w.full_name AS by, a.created_at AS "createdAt"`;
type ActivityRow = Omit<LeadActivityView, 'doneAt' | 'createdAt'> & { doneAt: Date | null; createdAt: Date };
const mapActivity = <T extends ActivityRow>(r: T) => ({ ...r, doneAt: r.doneAt && isoTime(r.doneAt), createdAt: isoTime(r.createdAt) });
export async function listActivities(db: Db, leadId: string): Promise<LeadActivityView[]> {
  const rows = await many<ActivityRow>(db, `SELECT ${ACTIVITY} FROM lead_activities a LEFT JOIN users w ON w.id = a.created_by WHERE a.company_id = $1 AND a.lead_id = $2 ORDER BY a.created_at DESC`, [db.companyId, leadId]);
  return rows.map(mapActivity);
}
export const findActivity = (db: Db, id: string) => one<{ leadId: string; done: boolean; dueOn: string | null }>(db, `SELECT lead_id AS "leadId", done_at IS NOT NULL AS done, due_on::text AS "dueOn" FROM lead_activities WHERE company_id = $1 AND id = $2`, [db.companyId, id]);
export async function finishActivity(db: Db, id: string, userId: string): Promise<void> {
  await db.client.query('UPDATE lead_activities SET done_at = now(), done_by = $3 WHERE company_id = $1 AND id = $2', [db.companyId, id, userId]);
}
export async function followUps(db: Db, today: string, ownerId: string | null): Promise<LeadFollowUpView[]> {
  const rows = await many<ActivityRow & { leadId: string; leadName: string; leadCode: string; phone: string | null; ownerId: string | null; ownerName: string | null }>(
    db,
    `SELECT ${ACTIVITY}, l.id AS "leadId", l.name AS "leadName", l.code AS "leadCode", l.phone, l.owner_id AS "ownerId", u.full_name AS "ownerName"
       FROM lead_activities a JOIN leads l ON l.company_id = a.company_id AND l.id = a.lead_id LEFT JOIN users w ON w.id = a.created_by LEFT JOIN users u ON u.id = l.owner_id
      WHERE a.company_id = $1 AND a.due_on IS NOT NULL AND a.done_at IS NULL AND ($2::uuid IS NULL OR l.owner_id = $2::uuid) ORDER BY a.due_on, l.code LIMIT 200`,
    [db.companyId, ownerId],
  );
  return rows.map(({ leadId, leadName, leadCode, phone, ownerId: owner, ownerName, ...a }) => ({
    ...mapActivity(a),
    lead: { id: leadId, name: leadName, code: leadCode, phone },
    owner: owner ? { id: owner, name: ownerName ?? '' } : null,
    overdue: a.dueOn !== null && a.dueOn < today,
  }));
}

export async function listHistory(db: Db, leadId: string) {
  const rows = await many<{ id: string; from: string | null; to: string; by: string | null; at: Date }>(
    db,
    `SELECT h.id, f.name AS "from", t.name AS "to", u.full_name AS by, h.created_at AS at FROM lead_stage_history h JOIN lead_stages t ON t.company_id = h.company_id AND t.id = h.to_stage_id
       LEFT JOIN lead_stages f ON f.company_id = h.company_id AND f.id = h.from_stage_id LEFT JOIN users u ON u.id = h.created_by WHERE h.company_id = $1 AND h.lead_id = $2 ORDER BY h.created_at DESC`,
    [db.companyId, leadId],
  );
  return rows.map((r) => ({ ...r, at: isoTime(r.at) }));
}

/** People by id, for the owner picker. */
export const people = (db: Pick<Db, 'client'>, ids: string[]) => many<{ id: string; name: string }>(db, `SELECT id, full_name AS name FROM users WHERE id = ANY($1::uuid[]) AND status = 'active' ORDER BY full_name`, [ids]);

// ------------------------------------------------------------------ report

/** Leads are counted on the Indian calendar day they were entered. */
const IN_PERIOD = `l.company_id = $1 AND (l.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2 AND $3`;
type Group = LeadReport['total'];
export async function report(db: Db, from: string, to: string): Promise<Pick<LeadReport, 'total' | 'funnel' | 'bySource' | 'byOwner' | 'lostReasons'>> {
  const params = [db.companyId, from, to];
  const grouped = (key: string) =>
    many<Group>(
      db,
      `SELECT ${key} AS key, count(*)::int AS leads, count(*) FILTER (WHERE s.kind = 'won')::int AS won, count(*) FILTER (WHERE s.kind = 'lost')::int AS lost,
              COALESCE(sum(l.expected_value) FILTER (WHERE s.kind = 'won'), 0)::numeric(18,2)::text AS "wonValue",
              round(100.0 * count(*) FILTER (WHERE s.kind = 'won') / NULLIF(count(*) FILTER (WHERE s.kind <> 'open'), 0), 1)::text AS "winRate"
         FROM leads l JOIN lead_stages s ON s.company_id = l.company_id AND s.id = l.stage_id LEFT JOIN users u ON u.id = l.owner_id
        WHERE ${IN_PERIOD} GROUP BY 1 ORDER BY 2 DESC, 1`,
      params,
    );
  const [total] = await grouped(`'all'::text`);
  return {
    total: total ?? { key: 'all', leads: 0, won: 0, lost: 0, wonValue: '0.00', winRate: null },
    bySource: await grouped('l.source'),
    byOwner: await grouped(`COALESCE(u.full_name, '')`),
    funnel: await many(
      db,
      `SELECT s.id AS "stageId", s.name, (SELECT count(DISTINCT h.lead_id)::int FROM lead_stage_history h JOIN leads l ON l.company_id = h.company_id AND l.id = h.lead_id WHERE h.to_stage_id = s.id AND ${IN_PERIOD}) AS reached
         FROM lead_stages s WHERE s.company_id = $1 ORDER BY CASE s.kind WHEN 'open' THEN 0 WHEN 'won' THEN 1 ELSE 2 END, s.position`,
      params,
    ),
    lostReasons: await many(
      db,
      `SELECT COALESCE(l.lost_reason, '') AS reason, count(*)::int AS leads FROM leads l JOIN lead_stages s ON s.company_id = l.company_id AND s.id = l.stage_id
        WHERE ${IN_PERIOD} AND s.kind = 'lost' GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 20`,
      params,
    ),
  };
}
