const COLUMNS = `id, scope_type, company_id, ca_firm_id, email, full_name, phone, role_ids, locale, token_hash, status,
  expires_at, (status = 'pending' AND expires_at < now()) AS is_expired, send_count, last_sent_at,
  invited_user_id, invited_by, accepted_at, revoked_at, created_at`;
function toRow(row) {
    return {
        id: row.id,
        scopeType: row.scope_type,
        scopeId: (row.scope_type === 'company' ? row.company_id : row.ca_firm_id),
        email: row.email,
        fullName: row.full_name,
        phone: row.phone,
        roleIds: row.role_ids,
        locale: row.locale,
        tokenHash: row.token_hash.trim(),
        status: row.status,
        expiresAt: row.expires_at,
        isExpired: row.is_expired,
        sendCount: row.send_count,
        lastSentAt: row.last_sent_at,
        invitedUserId: row.invited_user_id,
        invitedBy: row.invited_by,
        acceptedAt: row.accepted_at,
        revokedAt: row.revoked_at,
        createdAt: row.created_at,
    };
}
const SCOPE_COLUMN = { company: 'company_id', ca_firm: 'ca_firm_id' };
/** Inserts a pending invitation, or returns null when a pending one for this scope and e-mail already exists (the partial unique index). */
export async function insertInvitation(client, input) {
    const { rows } = await client.query(`INSERT INTO user_invitations
       (scope_type, company_id, ca_firm_id, email, full_name, phone, role_ids, locale, token_hash, expires_at, invited_user_id, invited_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7::uuid[], $8, $9, now() + ($10::int * interval '1 hour'), $11, $12)
     ON CONFLICT DO NOTHING
     RETURNING ${COLUMNS}`, [
        input.kind,
        input.kind === 'company' ? input.scopeId : null,
        input.kind === 'ca_firm' ? input.scopeId : null,
        input.email,
        input.fullName,
        input.phone,
        input.roleIds,
        input.locale,
        input.tokenHash,
        input.ttlHours,
        input.invitedUserId,
        input.invitedBy,
    ]);
    return rows[0] ? toRow(rows[0]) : null;
}
/** The pending (expired or not) invitation for this e-mail in this scope, if any. */
export async function findPendingByEmail(client, kind, scopeId, email) {
    const { rows } = await client.query(`SELECT ${COLUMNS} FROM user_invitations WHERE ${SCOPE_COLUMN[kind]} = $1 AND lower(email) = lower($2) AND status = 'pending'`, [scopeId, email]);
    return rows[0] ? toRow(rows[0]) : null;
}
/** One invitation of a scope, optionally locked FOR UPDATE. */
export async function findInScope(client, kind, scopeId, invitationId, options = {}) {
    const { rows } = await client.query(`SELECT ${COLUMNS} FROM user_invitations WHERE id = $1 AND ${SCOPE_COLUMN[kind]} = $2${options.lock ? ' FOR UPDATE' : ''}`, [invitationId, scopeId]);
    return rows[0] ? toRow(rows[0]) : null;
}
export async function listInvitations(client, input) {
    const where = [`${SCOPE_COLUMN[input.kind]} = $1`, `($2 = 'all' OR status::text = $2)`, `($3::text IS NULL OR position(lower($3) in lower(email)) > 0 OR position(lower($3) in lower(full_name)) > 0)`];
    const params = [input.scopeId, input.status, input.search ?? null];
    const { rows: counted } = await client.query(`SELECT count(*) AS total FROM user_invitations WHERE ${where.join(' AND ')}`, params);
    // `sortColumn` comes from the route's whitelist (parseSort), `sortDir` from its enum: never raw input.
    const { rows } = await client.query(`SELECT ${COLUMNS} FROM user_invitations WHERE ${where.join(' AND ')}
      ORDER BY ${input.sortColumn} ${input.sortDir === 'asc' ? 'ASC' : 'DESC'}, id
      LIMIT $4 OFFSET $5`, [...params, input.pageSize, (input.page - 1) * input.pageSize]);
    return { rows: rows.map(toRow), total: Number(counted[0]?.total ?? 0) };
}
/** Replaces the token and restarts the lifetime (a resend). Only a pending invitation changes; returns it, or null. */
export async function rotateToken(client, invitationId, tokenHash, ttlHours) {
    const { rows } = await client.query(`UPDATE user_invitations
        SET token_hash = $2, expires_at = now() + ($3::int * interval '1 hour'),
            send_count = send_count + 1, last_sent_at = now(), updated_at = now()
      WHERE id = $1 AND status = 'pending'
      RETURNING ${COLUMNS}`, [invitationId, tokenHash, ttlHours]);
    return rows[0] ? toRow(rows[0]) : null;
}
export async function markRevoked(client, invitationId, revokedBy) {
    const { rows } = await client.query(`UPDATE user_invitations
        SET status = 'revoked', revoked_at = now(), revoked_by = $2, updated_at = now()
      WHERE id = $1 AND status = 'pending'
      RETURNING ${COLUMNS}`, [invitationId, revokedBy]);
    return rows[0] ? toRow(rows[0]) : null;
}
/** Single use: flips a pending invitation to accepted; false when it was not pending (a concurrent accept won). */
export async function markAccepted(client, invitationId) {
    const { rowCount } = await client.query(`UPDATE user_invitations SET status = 'accepted', accepted_at = now(), updated_at = now() WHERE id = $1 AND status = 'pending' AND expires_at >= now()`, [invitationId]);
    return rowCount === 1;
}
/** Lookup by the token's hash (a unique index), optionally locking the row for the accept transaction. */
export async function findByTokenHash(client, tokenHash, options = {}) {
    const { rows } = await client.query(`SELECT ${COLUMNS} FROM user_invitations WHERE token_hash = $1${options.lock ? ' FOR UPDATE' : ''}`, [tokenHash]);
    return rows[0] ? toRow(rows[0]) : null;
}
/** The worker's read: the invitation by id (RLS: run under a platform session). */
export async function findById(client, invitationId) {
    const { rows } = await client.query(`SELECT ${COLUMNS} FROM user_invitations WHERE id = $1`, [invitationId]);
    return rows[0] ? toRow(rows[0]) : null;
}
//# sourceMappingURL=users.invitations.repository.js.map