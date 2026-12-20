const COLS = `id, document_id, storage_key, file_name, content_type, size_bytes, sha256, uploaded_by,
  to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at`;
const map = (r) => ({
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
export async function countLive(client, companyId, documentId) {
    const { rows } = await client.query(`SELECT count(*)::text AS n FROM purchase_attachments WHERE company_id = $1 AND document_id = $2 AND deleted_at IS NULL`, [companyId, documentId]);
    return Number(rows[0]?.n ?? '0');
}
export async function findLiveBySha(client, companyId, documentId, sha256) {
    const { rows } = await client.query(`SELECT 1 FROM purchase_attachments WHERE company_id = $1 AND document_id = $2 AND sha256 = $3 AND deleted_at IS NULL`, [companyId, documentId, sha256]);
    return rows.length > 0;
}
export async function findLive(client, companyId, documentId, id, forUpdate = false) {
    const { rows } = await client.query(`SELECT ${COLS} FROM purchase_attachments
      WHERE company_id = $1 AND document_id = $2 AND id = $3 AND deleted_at IS NULL${forUpdate ? ' FOR UPDATE' : ''}`, [companyId, documentId, id]);
    return rows[0] ? map(rows[0]) : null;
}
export async function insert(client, companyId, v) {
    const { rows } = await client.query(`INSERT INTO purchase_attachments (id, company_id, document_id, storage_key, file_name, content_type, size_bytes, sha256, uploaded_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING ${COLS}`, [v.id, companyId, v.documentId, v.storageKey, v.fileName, v.contentType, v.sizeBytes, v.sha256, v.uploadedBy]);
    return map(rows[0]);
}
/** Soft delete: the only change the table's guard allows. The file stays on disk. */
export async function softDelete(client, companyId, id, userId) {
    await client.query(`UPDATE purchase_attachments SET deleted_at = now(), deleted_by = $3 WHERE company_id = $1 AND id = $2 AND deleted_at IS NULL`, [companyId, id, userId]);
}
//# sourceMappingURL=purchase.attachments.repository.js.map