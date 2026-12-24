import { PORTAL_UPLOAD_KINDS } from '@books/shared';
import type { PortalKindCounts, PortalUploadCounts, PortalUploadFields, PortalUploadKind, PortalUploadListQuery, PortalUploadStatus } from '@books/shared';
import type { PoolClient } from 'pg';

import { escapeLike } from '../../lib/sql.js';

/**
 * SQL for the papers a customer sends (0077). No business rules. Company statements filter `company_id` on top of RLS; the
 * firm's reads go through `REACH`, on top of the firm's read-only RLS branch.
 */

export interface UploadRow {
  id: string;
  companyId: string;
  companyName: string;
  kind: PortalUploadKind;
  period: string;
  note: string | null;
  storageKey: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  status: PortalUploadStatus;
  statusReason: string | null;
  statusAt: string | null;
  usedAs: 'statement' | 'expense_receipt' | null;
  usedId: string | null;
  uploadedBy: string;
  uploaderName: string;
  viaType: string;
  viaId: string | null;
  source: 'app' | 'whatsapp';
  createdAt: string;
}

interface Db {
  id: string;
  company_id: string;
  company_name: string;
  kind: PortalUploadKind;
  period: string;
  note: string | null;
  storage_key: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  status: PortalUploadStatus;
  status_reason: string | null;
  status_at: Date | null;
  used_as: 'statement' | 'expense_receipt' | null;
  used_id: string | null;
  uploaded_by: string;
  uploader_name: string;
  uploaded_via_type: string;
  uploaded_via_id: string | null;
  source: 'app' | 'whatsapp';
  created_at: Date;
}

const SELECT = `SELECT u.id, u.company_id, c.name AS company_name, u.kind, u.period, u.note, u.storage_key, u.file_name, u.content_type, u.size_bytes, u.status,
         u.status_reason, u.status_at, u.used_as, u.used_id, u.uploaded_by, p.full_name AS uploader_name, u.uploaded_via_type, u.uploaded_via_id, u.source, u.created_at
    FROM customer_uploads u
    JOIN companies c ON c.id = u.company_id
    JOIN users p ON p.id = u.uploaded_by`;

const map = (r: Db): UploadRow => ({
  id: r.id,
  companyId: r.company_id,
  companyName: r.company_name,
  kind: r.kind,
  period: r.period,
  note: r.note,
  storageKey: r.storage_key,
  fileName: r.file_name,
  contentType: r.content_type,
  sizeBytes: r.size_bytes,
  status: r.status,
  statusReason: r.status_reason,
  statusAt: r.status_at?.toISOString() ?? null,
  usedAs: r.used_as,
  usedId: r.used_id,
  uploadedBy: r.uploaded_by,
  uploaderName: r.uploader_name,
  viaType: r.uploaded_via_type,
  viaId: r.uploaded_via_id,
  source: r.source,
  createdAt: r.created_at.toISOString(),
});

// ------------------------------------------------------------------ whose papers

export interface FirmScope {
  firmId: string;
  userId: string;
  /** Without firm-wide reach: only the customers the person is assigned to. */
  staffOnly: boolean;
}

/** The customers a firm's person can reach. `$1` = firm, `$2` = the user, or null with firm-wide reach. */
export const REACH = `SELECT e.company_id FROM ca_firm_clients e
   WHERE e.ca_firm_id = $1::uuid AND e.status = 'active'
     AND ($2::uuid IS NULL OR EXISTS (
           SELECT 1 FROM ca_firm_client_staff st WHERE st.user_id = $2::uuid AND st.ca_firm_id = $1::uuid AND st.company_id = e.company_id))`;
export const reachOf = (s: FirmScope): [string, string | null] => [s.firmId, s.staffOnly ? s.userId : null];

/** Either one company's papers, or those of every customer in reach. */
export type Whose = { companyId: string } | { firm: FirmScope };
function base(whose: Whose): { where: string; params: unknown[] } {
  return 'companyId' in whose
    ? { where: 'u.deleted_at IS NULL AND u.company_id = $1', params: [whose.companyId] }
    : { where: `u.deleted_at IS NULL AND u.company_id IN (${REACH})`, params: reachOf(whose.firm) };
}

export type ListFilter = Pick<PortalUploadListQuery, 'kind' | 'status' | 'period' | 'search' | 'page' | 'pageSize'> & { companyId?: string | undefined };

/** The page, the total, and how many are in each state for the same filters without the state one. */
export async function list(client: PoolClient, whose: Whose, q: ListFilter): Promise<{ rows: UploadRow[]; total: number; counts: PortalUploadCounts }> {
  const { where: scope, params } = base(whose);
  let where = scope;
  const add = (value: unknown, clause: (p: string) => string): void => {
    params.push(value);
    where += ` AND ${clause(`$${params.length}`)}`;
  };
  if (q.companyId) add(q.companyId, (p) => `u.company_id = ${p}::uuid`);
  if (q.kind) add(q.kind, (p) => `u.kind = ${p}`);
  if (q.period) add(q.period, (p) => `u.period = ${p}`);
  if (q.search) add(`%${escapeLike(q.search)}%`, (p) => `(u.file_name ILIKE ${p} OR u.note ILIKE ${p} OR c.name ILIKE ${p})`);

  const found = await client.query<{ status: PortalUploadStatus; n: number }>(
    `SELECT u.status, count(*)::int AS n FROM customer_uploads u JOIN companies c ON c.id = u.company_id WHERE ${where} GROUP BY u.status`,
    params,
  );
  const counts: PortalUploadCounts = { new: 0, done: 0, resend: 0 };
  for (const r of found.rows) counts[r.status] = r.n;
  const total = q.status ? counts[q.status] : counts.new + counts.done + counts.resend;

  if (q.status) add(q.status, (p) => `u.status = ${p}`);
  const { rows } = await client.query<Db>(`${SELECT} WHERE ${where} ORDER BY u.created_at DESC, u.id LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [
    ...params,
    q.pageSize,
    (q.page - 1) * q.pageSize,
  ]);
  return { rows: rows.map(map), total, counts };
}

export async function findMany(client: PoolClient, whose: Whose, ids: string[]): Promise<UploadRow[]> {
  const { where, params } = base(whose);
  const { rows } = await client.query<Db>(`${SELECT} WHERE ${where} AND u.id = ANY($${params.length + 1}::uuid[]) ORDER BY u.created_at, u.id`, [...params, ids]);
  return rows.map(map);
}

/** Locks one paper for a change, then reads it. */
export async function lockOne(client: PoolClient, companyId: string, id: string): Promise<UploadRow | null> {
  await client.query('SELECT 1 FROM customer_uploads WHERE company_id = $1 AND id = $2 AND deleted_at IS NULL FOR UPDATE', [companyId, id]);
  return (await findMany(client, { companyId }, [id]))[0] ?? null;
}

const KIND_COUNTS = PORTAL_UPLOAD_KINDS.map((k) => `count(*) FILTER (WHERE u.kind = '${k}')::int AS ${k}`).join(', ');

export async function countByMonth(client: PoolClient, companyId: string, periods: string[]): Promise<Map<string, PortalKindCounts>> {
  const { rows } = await client.query<PortalKindCounts & { period: string }>(
    `SELECT u.period, ${KIND_COUNTS} FROM customer_uploads u
      WHERE u.company_id = $1 AND u.deleted_at IS NULL AND u.status <> 'resend' AND u.period = ANY($2::text[]) GROUP BY u.period`,
    [companyId, periods],
  );
  return new Map(rows.map(({ period, ...kinds }) => [period, kinds]));
}

export async function countByStatus(client: PoolClient, companyId: string): Promise<PortalUploadCounts> {
  const { rows } = await client.query<PortalUploadCounts>(
    `SELECT count(*) FILTER (WHERE status = 'new')::int AS new, count(*) FILTER (WHERE status = 'done')::int AS done, count(*) FILTER (WHERE status = 'resend')::int AS resend
       FROM customer_uploads WHERE company_id = $1 AND deleted_at IS NULL`,
    [companyId],
  );
  return rows[0]!;
}

// ------------------------------------------------------------------ writes

export interface NewUpload {
  id: string;
  companyId: string;
  fields: PortalUploadFields;
  storageKey: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
  uploadedBy: string;
  viaType: string;
  viaId: string | null;
  source: 'app' | 'whatsapp';
}

/** False when this company already sent the same bytes. */
export async function insert(client: PoolClient, u: NewUpload): Promise<boolean> {
  const { rowCount } = await client.query(
    `INSERT INTO customer_uploads (id, company_id, kind, period, note, storage_key, file_name, content_type, size_bytes, sha256, uploaded_by, uploaded_via_type, uploaded_via_id, source)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
     ON CONFLICT (company_id, sha256) WHERE deleted_at IS NULL DO NOTHING`,
    [u.id, u.companyId, u.fields.kind, u.fields.period, u.fields.note || null, u.storageKey, u.fileName, u.contentType, u.sizeBytes, u.sha256, u.uploadedBy, u.viaType, u.viaId, u.source],
  );
  return rowCount === 1;
}

/** Papers that were already put to use keep their state. Returns the ones that changed. */
export async function setStatus(
  client: PoolClient,
  companyId: string,
  ids: string[],
  next: { status: PortalUploadStatus; reason: string | null; userId: string },
): Promise<string[]> {
  const { rows } = await client.query<{ id: string }>(
    `UPDATE customer_uploads SET status = $3, status_reason = $4, status_by = $5, status_at = now(), updated_at = now()
      WHERE company_id = $1 AND id = ANY($2::uuid[]) AND deleted_at IS NULL AND used_id IS NULL
        AND (status <> $3 OR status_reason IS DISTINCT FROM $4)
      RETURNING id`,
    [companyId, ids, next.status, next.reason, next.userId],
  );
  return rows.map((r) => r.id);
}

export async function markUsed(client: PoolClient, companyId: string, id: string, used: { as: string; id: string; userId: string }): Promise<void> {
  await client.query(
    `UPDATE customer_uploads SET status = 'done', status_reason = NULL, status_by = $5, status_at = now(), used_as = $3, used_id = $4, updated_at = now()
      WHERE company_id = $1 AND id = $2`,
    [companyId, id, used.as, used.id, used.userId],
  );
}

/** Moves papers nobody has worked on yet to another kind or month. Returns the ones that moved. */
export async function relabel(client: PoolClient, companyId: string, ids: string[], next: { kind: PortalUploadKind | null; period: string | null }): Promise<string[]> {
  const { rows } = await client.query<{ id: string }>(
    `UPDATE customer_uploads SET kind = coalesce($3, kind), period = coalesce($4, period), updated_at = now()
      WHERE company_id = $1 AND id = ANY($2::uuid[]) AND deleted_at IS NULL AND status = 'new' RETURNING id`,
    [companyId, ids, next.kind, next.period],
  );
  return rows.map((r) => r.id);
}

/** Soft delete; the bytes stay on disk. */
export async function softDelete(client: PoolClient, companyId: string, id: string, userId: string): Promise<void> {
  await client.query('UPDATE customer_uploads SET deleted_at = now(), deleted_by = $3, updated_at = now() WHERE company_id = $1 AND id = $2 AND deleted_at IS NULL', [companyId, id, userId]);
}
