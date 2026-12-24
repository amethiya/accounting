import type { PoolClient } from 'pg';

/**
 * T-1802 - SQL for `client_request_files`; no business rules (HANDOFF section 3.1). Every statement filters
 * `company_id` (HANDOFF rule 8) on top of forced RLS. A file inherits the visibility of its message.
 */
export interface FileRow {
  id: string;
  requestId: string;
  messageId: string;
  storageKey: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
  uploadedBy: string;
  createdAt: string;
  deletedAt: string | null;
  /** Of the message the file belongs to. */
  visibility: 'shared' | 'internal';
  viaType: string;
  viaId: string | null;
}

interface Db {
  id: string;
  request_id: string;
  message_id: string;
  storage_key: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  sha256: string;
  uploaded_by: string;
  created_at: Date;
  deleted_at: Date | null;
  visibility: 'shared' | 'internal';
  author_via_type: string;
  author_via_id: string | null;
}

const SELECT = `f.id, f.request_id, f.message_id, f.storage_key, f.file_name, f.content_type, f.size_bytes, f.sha256, f.uploaded_by,
  f.created_at, f.deleted_at, m.visibility, m.author_via_type, m.author_via_id
  FROM client_request_files f
  JOIN client_request_messages m ON m.company_id = f.company_id AND m.id = f.message_id`;

const map = (r: Db): FileRow => ({
  id: r.id,
  requestId: r.request_id,
  messageId: r.message_id,
  storageKey: r.storage_key,
  fileName: r.file_name,
  contentType: r.content_type,
  sizeBytes: r.size_bytes,
  sha256: r.sha256,
  uploadedBy: r.uploaded_by,
  createdAt: r.created_at.toISOString(),
  deletedAt: r.deleted_at ? r.deleted_at.toISOString() : null,
  visibility: r.visibility,
  viaType: r.author_via_type,
  viaId: r.author_via_id,
});

/** Live and removed files of a request, oldest first; internal-message files only when `includeInternal`. */
export async function listForRequest(client: PoolClient, companyId: string, requestId: string, includeInternal: boolean): Promise<FileRow[]> {
  const { rows } = await client.query<Db>(
    `SELECT ${SELECT} WHERE f.company_id = $1 AND f.request_id = $2 AND ($3 OR m.visibility = 'shared') ORDER BY f.created_at, f.id`,
    [companyId, requestId, includeInternal],
  );
  return rows.map(map);
}

export async function findById(client: PoolClient, companyId: string, requestId: string, id: string, forUpdate = false): Promise<FileRow | null> {
  // The lock goes on its own statement: it cannot be combined with the join.
  if (forUpdate) await client.query(`SELECT 1 FROM client_request_files WHERE company_id = $1 AND request_id = $2 AND id = $3 FOR UPDATE`, [companyId, requestId, id]);
  const { rows } = await client.query<Db>(`SELECT ${SELECT} WHERE f.company_id = $1 AND f.request_id = $2 AND f.id = $3`, [companyId, requestId, id]);
  return rows[0] ? map(rows[0]) : null;
}

/** Live files on the request, both visibilities (the 25-file limit counts them all). */
export async function countLive(client: PoolClient, companyId: string, requestId: string): Promise<number> {
  const { rows } = await client.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM client_request_files WHERE company_id = $1 AND request_id = $2 AND deleted_at IS NULL`,
    [companyId, requestId],
  );
  return rows[0]!.n;
}

export async function findLiveBySha(
  client: PoolClient,
  companyId: string,
  requestId: string,
  sha256: string,
): Promise<{ fileName: string; createdAt: string } | null> {
  const { rows } = await client.query<{ file_name: string; created_at: Date }>(
    `SELECT file_name, created_at FROM client_request_files WHERE company_id = $1 AND request_id = $2 AND sha256 = $3 AND deleted_at IS NULL`,
    [companyId, requestId, sha256],
  );
  return rows[0] ? { fileName: rows[0].file_name, createdAt: rows[0].created_at.toISOString() } : null;
}

export interface NewFile {
  id: string;
  companyId: string;
  requestId: string;
  messageId: string;
  storageKey: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
  uploadedBy: string;
}

export async function insert(client: PoolClient, f: NewFile): Promise<void> {
  await client.query(
    `INSERT INTO client_request_files (id, company_id, request_id, message_id, storage_key, file_name, content_type, size_bytes, sha256, uploaded_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [f.id, f.companyId, f.requestId, f.messageId, f.storageKey, f.fileName, f.contentType, f.sizeBytes, f.sha256, f.uploadedBy],
  );
}

/** Soft delete; the bytes stay on disk (Q-CP-02 A). */
export async function softDelete(client: PoolClient, companyId: string, id: string, userId: string): Promise<void> {
  await client.query(`UPDATE client_request_files SET deleted_at = now(), deleted_by = $3 WHERE company_id = $1 AND id = $2 AND deleted_at IS NULL`, [companyId, id, userId]);
}

/** Hours since upload, computed by the database clock. */
export async function ageHours(client: PoolClient, companyId: string, id: string): Promise<number> {
  const { rows } = await client.query<{ h: number }>(`SELECT extract(epoch FROM (now() - created_at)) / 3600 AS h FROM client_request_files WHERE company_id = $1 AND id = $2`, [companyId, id]);
  return Number(rows[0]!.h);
}
