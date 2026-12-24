import type { FileFolder, FileSource, FileStoreFolder } from '@books/shared';
import type { PoolClient } from 'pg';

import { escapeLike } from '../../lib/sql.js';

/**
 * T-2601 - SQL for the file store; no business rules (HANDOFF section 3.1). Reads go through `company_files_index`
 * (0051, security_invoker), writes only touch `document_files`. Every statement filters `company_id` on top of RLS.
 */

/** What the caller may see, decided by the service. A folder that is not listed is never returned. */
export interface Visibility {
  folders: FileFolder[];
  /** Include files on the accounting firm's internal notes. */
  internal: boolean;
  /** Requests linked to one of these item types are visible; unlinked ones always are. */
  linkTypes: string[];
}

export interface FileRow {
  source: FileSource;
  id: string;
  folder: FileFolder;
  storageKey: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  note: string | null;
  uploadedBy: string;
  viaType: string | null;
  viaId: string | null;
  createdAt: string;
  parentType: string | null;
  parentId: string | null;
  parentLabel: string | null;
  internal: boolean;
}

interface Db {
  source: FileSource;
  id: string;
  folder: FileFolder;
  storage_key: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  note: string | null;
  uploaded_by: string;
  via_type: string | null;
  via_id: string | null;
  created_at: Date;
  parent_type: string | null;
  parent_id: string | null;
  parent_label: string | null;
  internal: boolean;
}

const COLUMNS = `source, id, folder, storage_key, file_name, content_type, size_bytes, note, uploaded_by, via_type, via_id, created_at,
  parent_type, parent_id, parent_label, internal`;

const map = (r: Db): FileRow => ({
  source: r.source,
  id: r.id,
  folder: r.folder,
  storageKey: r.storage_key,
  fileName: r.file_name,
  contentType: r.content_type,
  sizeBytes: r.size_bytes,
  note: r.note,
  uploadedBy: r.uploaded_by,
  viaType: r.via_type,
  viaId: r.via_id,
  createdAt: r.created_at.toISOString(),
  parentType: r.parent_type,
  parentId: r.parent_id,
  parentLabel: r.parent_label,
  internal: r.internal,
});

/** The one visibility predicate, shared by the list, the folder counts and the download. Uses $1-$4. */
const VISIBLE = `company_id = $1 AND folder = ANY($2::text[]) AND (NOT internal OR $3) AND (link_type IS NULL OR link_type = ANY($4::text[]))`;
const visibleParams = (companyId: string, v: Visibility): unknown[] => [companyId, v.folders, v.internal, v.linkTypes];

const ORDER = {
  'createdAt:desc': 'created_at DESC, id',
  'createdAt:asc': 'created_at, id',
  'fileName:asc': 'lower(file_name), id',
  'fileName:desc': 'lower(file_name) DESC, id',
} as const;

export interface ListInput {
  folder?: FileFolder | undefined;
  search?: string | undefined;
  sort: keyof typeof ORDER;
  page: number;
  pageSize: number;
}

export async function list(client: PoolClient, companyId: string, v: Visibility, q: ListInput): Promise<{ rows: FileRow[]; total: number }> {
  const params = visibleParams(companyId, v);
  let where = VISIBLE;
  if (q.folder) {
    params.push(q.folder);
    where += ` AND folder = $${params.length}`;
  }
  if (q.search) {
    params.push(`%${escapeLike(q.search)}%`);
    const p = `$${params.length}`;
    where += ` AND (file_name ILIKE ${p} OR note ILIKE ${p} OR parent_label ILIKE ${p})`;
  }
  const total = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM company_files_index WHERE ${where}`, params);
  const { rows } = await client.query<Db>(
    `SELECT ${COLUMNS} FROM company_files_index WHERE ${where} ORDER BY ${ORDER[q.sort]} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, q.pageSize, (q.page - 1) * q.pageSize],
  );
  return { rows: rows.map(map), total: total.rows[0]!.n };
}

export async function countByFolder(client: PoolClient, companyId: string, v: Visibility): Promise<Map<FileFolder, number>> {
  const { rows } = await client.query<{ folder: FileFolder; n: number }>(
    `SELECT folder, count(*)::int AS n FROM company_files_index WHERE ${VISIBLE} GROUP BY folder`,
    visibleParams(companyId, v),
  );
  return new Map(rows.map((r) => [r.folder, r.n]));
}

export async function findVisible(client: PoolClient, companyId: string, v: Visibility, source: FileSource, ids: string[]): Promise<FileRow[]> {
  const { rows } = await client.query<Db>(
    `SELECT ${COLUMNS} FROM company_files_index WHERE ${VISIBLE} AND source = $5 AND id = ANY($6::uuid[]) ORDER BY created_at, lower(file_name), id`,
    [...visibleParams(companyId, v), source, ids],
  );
  return rows.map(map);
}

/** Locks a stored paper for a change; the caller then re-reads it through `findVisible`. */
export async function lock(client: PoolClient, companyId: string, id: string): Promise<void> {
  await client.query(`SELECT 1 FROM document_files WHERE company_id = $1 AND id = $2 AND deleted_at IS NULL FOR UPDATE`, [companyId, id]);
}

export interface NewFile {
  id: string;
  companyId: string;
  folder: FileStoreFolder;
  storageKey: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
  note: string | null;
  uploadedBy: string;
  viaType: string;
  viaId: string | null;
}

/** False when the same bytes are already kept for this company (`document_files_dup_idx`); nothing is written then. */
export async function insert(client: PoolClient, f: NewFile): Promise<boolean> {
  const { rowCount } = await client.query(
    `INSERT INTO document_files (id, company_id, folder, storage_key, file_name, content_type, size_bytes, sha256, note, uploaded_by, uploaded_via_type, uploaded_via_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
     ON CONFLICT (company_id, sha256) WHERE deleted_at IS NULL DO NOTHING`,
    [f.id, f.companyId, f.folder, f.storageKey, f.fileName, f.contentType, f.sizeBytes, f.sha256, f.note, f.uploadedBy, f.viaType, f.viaId],
  );
  return rowCount === 1;
}

export async function update(client: PoolClient, companyId: string, id: string, next: { fileName: string; folder: FileStoreFolder; note: string | null }): Promise<void> {
  await client.query(`UPDATE document_files SET file_name = $3, folder = $4, note = $5, updated_at = now() WHERE company_id = $1 AND id = $2 AND deleted_at IS NULL`, [
    companyId,
    id,
    next.fileName,
    next.folder,
    next.note,
  ]);
}

/** Soft delete; the bytes stay on disk. */
export async function softDelete(client: PoolClient, companyId: string, id: string, userId: string): Promise<void> {
  await client.query(`UPDATE document_files SET deleted_at = now(), deleted_by = $3 WHERE company_id = $1 AND id = $2 AND deleted_at IS NULL`, [companyId, id, userId]);
}
