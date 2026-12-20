const SELECT = `f.id, f.request_id, f.message_id, f.storage_key, f.file_name, f.content_type, f.size_bytes, f.sha256, f.uploaded_by,
  f.created_at, f.deleted_at, m.visibility, m.author_via_type, m.author_via_id
  FROM client_request_files f
  JOIN client_request_messages m ON m.company_id = f.company_id AND m.id = f.message_id`;
const map = (r) => ({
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
export async function listForRequest(client, companyId, requestId, includeInternal) {
    const { rows } = await client.query(`SELECT ${SELECT} WHERE f.company_id = $1 AND f.request_id = $2 AND ($3 OR m.visibility = 'shared') ORDER BY f.created_at, f.id`, [companyId, requestId, includeInternal]);
    return rows.map(map);
}
export async function findById(client, companyId, requestId, id, forUpdate = false) {
    // The lock goes on its own statement: it cannot be combined with the join.
    if (forUpdate)
        await client.query(`SELECT 1 FROM client_request_files WHERE company_id = $1 AND request_id = $2 AND id = $3 FOR UPDATE`, [companyId, requestId, id]);
    const { rows } = await client.query(`SELECT ${SELECT} WHERE f.company_id = $1 AND f.request_id = $2 AND f.id = $3`, [companyId, requestId, id]);
    return rows[0] ? map(rows[0]) : null;
}
/** Live files on the request, both visibilities (the 25-file limit counts them all). */
export async function countLive(client, companyId, requestId) {
    const { rows } = await client.query(`SELECT count(*)::int AS n FROM client_request_files WHERE company_id = $1 AND request_id = $2 AND deleted_at IS NULL`, [companyId, requestId]);
    return rows[0].n;
}
export async function findLiveBySha(client, companyId, requestId, sha256) {
    const { rows } = await client.query(`SELECT file_name, created_at FROM client_request_files WHERE company_id = $1 AND request_id = $2 AND sha256 = $3 AND deleted_at IS NULL`, [companyId, requestId, sha256]);
    return rows[0] ? { fileName: rows[0].file_name, createdAt: rows[0].created_at.toISOString() } : null;
}
export async function insert(client, f) {
    await client.query(`INSERT INTO client_request_files (id, company_id, request_id, message_id, storage_key, file_name, content_type, size_bytes, sha256, uploaded_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [f.id, f.companyId, f.requestId, f.messageId, f.storageKey, f.fileName, f.contentType, f.sizeBytes, f.sha256, f.uploadedBy]);
}
/** Soft delete; the bytes stay on disk (Q-CP-02 A). */
export async function softDelete(client, companyId, id, userId) {
    await client.query(`UPDATE client_request_files SET deleted_at = now(), deleted_by = $3 WHERE company_id = $1 AND id = $2 AND deleted_at IS NULL`, [companyId, id, userId]);
}
/** Hours since upload, computed by the database clock. */
export async function ageHours(client, companyId, id) {
    const { rows } = await client.query(`SELECT extract(epoch FROM (now() - created_at)) / 3600 AS h FROM client_request_files WHERE company_id = $1 AND id = $2`, [companyId, id]);
    return Number(rows[0].h);
}
//# sourceMappingURL=client-requests.files.repository.js.map