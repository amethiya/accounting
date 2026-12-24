import type { NoticeFileKind, NoticeListQuery, NoticeOutcome, NoticeStatus, NoticeSummary, NoticeTax, PracticeNoticeQuery } from '@books/shared';

import { likeTerm, many, one, pageQuery, type ModuleCtx } from '../../common/module-kit.js';

type Db = Pick<ModuleCtx, 'client' | 'companyId'>;

export interface NoticeRow {
  id: string;
  code: string;
  tax: NoticeTax;
  subject: string;
  reference: string | null;
  section: string | null;
  period: string | null;
  receivedOn: string;
  replyBy: string;
  demand: string | null;
  handlerId: string | null;
  handlerName: string | null;
  notes: string | null;
  status: NoticeStatus;
  reply: string | null;
  repliedOn: string | null;
  replyReference: string | null;
  closedOn: string | null;
  outcome: NoticeOutcome | null;
  outcomeNote: string | null;
  fileCount: number;
  version: number;
}
const COLUMNS = `n.id, n.code, n.tax, n.subject, n.reference, n.section, n.period, n.received_on::text AS "receivedOn", n.reply_by::text AS "replyBy", n.demand::text AS demand,
  n.handler_id AS "handlerId", u.full_name AS "handlerName", n.notes, n.status, n.reply, n.replied_on::text AS "repliedOn", n.reply_reference AS "replyReference",
  n.closed_on::text AS "closedOn", n.outcome, n.outcome_note AS "outcomeNote", n.version,
  (SELECT count(*)::int FROM tax_notice_files f WHERE f.company_id = n.company_id AND f.notice_id = n.id AND f.removed_at IS NULL) AS "fileCount"`;
const FROM = 'FROM tax_notices n LEFT JOIN users u ON u.id = n.handler_id';
/** `$2` = what to show, `$3` = today, `$4` = the last day that counts as soon. */
const SHOW = `($2 = 'all' OR ($2 IN ('open', 'replied', 'closed') AND n.status = $2) OR ($2 = 'late' AND n.status = 'open' AND n.reply_by < $3::date)
   OR ($2 = 'soon' AND n.status = 'open' AND n.reply_by BETWEEN $3::date AND $4::date))`;
/** Open ones first by reply date, then the latest. */
const ORDER = `ORDER BY (n.status = 'open') DESC, CASE WHEN n.status = 'open' THEN n.reply_by END, n.received_on DESC, n.code DESC`;
const COUNTS = `count(*) FILTER (WHERE n.status = 'open')::int AS open, count(*) FILTER (WHERE n.status = 'open' AND n.reply_by < $2::date)::int AS late,
  count(*) FILTER (WHERE n.status = 'open' AND n.reply_by BETWEEN $2::date AND $3::date)::int AS soon,
  COALESCE(sum(n.demand) FILTER (WHERE n.status <> 'closed'), 0)::numeric(18,2)::text AS demand`;

export const list = (db: Db, q: NoticeListQuery, today: string, soon: string, userId: string) =>
  pageQuery<NoticeRow, NoticeRow>(
    db,
    q,
    `SELECT ${COLUMNS}, count(*) OVER ()::text AS total_rows ${FROM} WHERE n.company_id = $1 AND ${SHOW}
        AND ($5::text IS NULL OR n.tax = $5) AND ($6::uuid IS NULL OR n.handler_id = $6)
        AND ($7::text IS NULL OR n.subject ILIKE $7 OR n.reference ILIKE $7 OR n.code ILIKE $7 OR u.full_name ILIKE $7) ${ORDER}`,
    [db.companyId, q.show, today, soon, q.tax ?? null, q.mine ? userId : null, likeTerm(q.search)],
    (r) => r,
  );
export const find = (db: Db, id: string) => one<NoticeRow>(db, `SELECT ${COLUMNS} ${FROM} WHERE n.company_id = $1 AND n.id = $2`, [db.companyId, id]);
export const summary = async (db: Db, today: string, soon: string) => (await one<NoticeSummary>(db, `SELECT ${COUNTS} FROM tax_notices n WHERE n.company_id = $1`, [db.companyId, today, soon]))!;

// ----------------------------------------------------------------- the firm's list

export interface FirmScope {
  client: ModuleCtx['client'];
  firmId: string;
  userId: string;
  /** Only the clients this person is put on. */
  staffOnly: boolean;
}
/** Actively engaged clients of the firm in `$1`, on top of the RLS firm branch. */
const clientsOf = (userParam: number): string =>
  `n.company_id IN (SELECT e.company_id FROM ca_firm_clients e WHERE e.ca_firm_id = $1::uuid AND e.status = 'active')
   AND ($${userParam}::uuid IS NULL OR n.company_id IN (SELECT st.company_id FROM ca_firm_client_staff st WHERE st.user_id = $${userParam} AND st.ca_firm_id = $1::uuid))`;
const staffId = (s: FirmScope): string | null => (s.staffOnly ? s.userId : null);

export type FirmNoticeRow = NoticeRow & { companyId: string; companyName: string };
export const listForFirm = (s: FirmScope, q: PracticeNoticeQuery, today: string, soon: string) =>
  pageQuery<FirmNoticeRow, FirmNoticeRow>(
    s,
    q,
    `SELECT ${COLUMNS}, c.id AS "companyId", c.name AS "companyName", count(*) OVER ()::text AS total_rows ${FROM} JOIN companies c ON c.id = n.company_id
      WHERE ${clientsOf(7)} AND ${SHOW} AND ($5::text IS NULL OR n.tax = $5)
        AND ($6::text IS NULL OR n.subject ILIKE $6 OR n.reference ILIKE $6 OR c.name ILIKE $6 OR u.full_name ILIKE $6) ${ORDER}`,
    [s.firmId, q.show, today, soon, q.tax ?? null, likeTerm(q.search), staffId(s)],
    (r) => r,
  );
export const firmSummary = async (s: FirmScope, today: string, soon: string) =>
  (await one<NoticeSummary>(s, `SELECT ${COUNTS} FROM tax_notices n WHERE ${clientsOf(4)}`, [s.firmId, today, soon, staffId(s)]))!;

// --------------------------------------------------------------------------- files

export interface NoticeFileRow {
  id: string;
  kind: NoticeFileKind;
  storageKey: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedBy: string;
  createdAt: Date;
}
const FILES = `SELECT f.id, f.kind, f.storage_key AS "storageKey", f.file_name AS "fileName", f.content_type AS "contentType", f.size_bytes::int AS "sizeBytes", u.full_name AS "uploadedBy",
  f.created_at AS "createdAt" FROM tax_notice_files f JOIN users u ON u.id = f.uploaded_by WHERE f.company_id = $1 AND f.notice_id = $2 AND f.removed_at IS NULL`;
export const listFiles = (db: Db, noticeId: string) => many<NoticeFileRow>(db, `${FILES} ORDER BY f.created_at, f.file_name, f.id`, [db.companyId, noticeId]);
export const findFile = (db: Db, noticeId: string, id: string) => one<NoticeFileRow>(db, `${FILES} AND f.id = $3`, [db.companyId, noticeId, id]);
export async function removeFile(db: Db, id: string, userId: string): Promise<void> {
  await db.client.query('UPDATE tax_notice_files SET removed_at = now(), removed_by = $3 WHERE company_id = $1 AND id = $2', [db.companyId, id, userId]);
}

/** Open notices whose reply date is between two days, for the daily check. */
export const dueBetween = (db: Db, from: string, to: string) =>
  many<{ id: string; code: string; subject: string; replyBy: string; handlerId: string | null }>(
    db,
    `SELECT id, code, subject, reply_by::text AS "replyBy", handler_id AS "handlerId" FROM tax_notices WHERE company_id = $1 AND status = 'open' AND reply_by BETWEEN $2::date AND $3::date ORDER BY reply_by, code`,
    [db.companyId, from, to],
  );
