import type { PoolClient } from 'pg';

/**
 * T-1406 data access for `purchase_attachments`: plain SQL through the caller's client, every
 * statement filtering `company_id` on top of forced RLS (HANDOFF section 9.8). No business logic.
 * The read used by the document detail lives in `purchase.documents.repository.ts`.
 */
export interface AttachmentFull {
  id: string;
  documentId: string;
  storageKey: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
  uploadedBy: string;
  createdAt: string;
}

const COLS = `id, document_id, storage_key, file_name, content_type, size_bytes, sha256, uploaded_by,
  to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at`;

interface Row {
  id: string;
  document_id: string;
  storage_key: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  sha256: string;
  uploaded_by: string;
  created_at: string;
}

const map = (r: Row): AttachmentFull => ({
  id: r.id,
  documentId: r.document_id,
  storageKey: r.storage_key,
  fileName: r.file_name,
  contentType: r.content_type,
  sizeBytes: r.size_bytes,
  sha256: r.sha256,
  uploadedBy: r.uploaded_by,
  createdAt: r.created_at,
});

export async function countLive(client: PoolClient, companyId: string, documentId: string): Promise<number> {
  const { rows } = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM purchase_attachments WHERE company_id = $1 AND document_id = $2 AND deleted_at IS NULL`,
    [companyId, documentId],
  );
  return Number(rows[0]?.n ?? '0');
}

export async function findLiveBySha(client: PoolClient, companyId: string, documentId: string, sha256: string): Promise<boolean> {
  const { rows } = await client.query(
    `SELECT 1 FROM purchase_attachments WHERE company_id = $1 AND document_id = $2 AND sha256 = $3 AND deleted_at IS NULL`,
    [companyId, documentId, sha256],
  );
  return rows.length > 0;
}

export async function findLive(client: PoolClient, companyId: string, documentId: string, id: string, forUpdate = false): Promise<AttachmentFull | null> {
  const { rows } = await client.query<Row>(
    `SELECT ${COLS} FROM purchase_attachments
      WHERE company_id = $1 AND document_id = $2 AND id = $3 AND deleted_at IS NULL${forUpdate ? ' FOR UPDATE' : ''}`,
    [companyId, documentId, id],
  );
  return rows[0] ? map(rows[0]) : null;
}

export async function insert(
  client: PoolClient,
  companyId: string,
  v: { id: string; documentId: string; storageKey: string; fileName: string; contentType: string; sizeBytes: number; sha256: string; uploadedBy: string },
): Promise<AttachmentFull> {
  const { rows } = await client.query<Row>(
    `INSERT INTO purchase_attachments (id, company_id, document_id, storage_key, file_name, content_type, size_bytes, sha256, uploaded_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING ${COLS}`,
    [v.id, companyId, v.documentId, v.storageKey, v.fileName, v.contentType, v.sizeBytes, v.sha256, v.uploadedBy],
  );
  return map(rows[0]!);
}

/** Soft delete: the only change the table's guard allows. The file stays on disk. */
export async function softDelete(client: PoolClient, companyId: string, id: string, userId: string): Promise<void> {
  await client.query(
    `UPDATE purchase_attachments SET deleted_at = now(), deleted_by = $3 WHERE company_id = $1 AND id = $2 AND deleted_at IS NULL`,
    [companyId, id, userId],
  );
}
