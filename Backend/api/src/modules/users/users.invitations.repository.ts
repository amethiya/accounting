import type { PoolClient } from 'pg';

import { PLATFORM_SCOPE_KEY } from './users.members.repository.js';
import type { MembershipKind } from './users.members.repository.js';

/**
 * Data access for `user_invitations` (T-0703), which this module owns. No
 * business rules. Every function takes the caller's client, so the tenant's
 * RLS applies (platform for the public routes and the worker, the company or
 * firm for the authenticated ones).
 *
 * The token is never a parameter here: only its SHA-256 hex (`tokenHash`) is,
 * and no function returns it except `findByTokenHash`'s own lookup key.
 * Table and column names below are fixed strings, never input.
 */

export type InvitationDbStatus = 'pending' | 'accepted' | 'revoked';

export interface InvitationRow {
  id: string;
  scopeType: MembershipKind;
  scopeId: string;
  email: string;
  fullName: string;
  phone: string;
  roleIds: string[];
  /** M44: a partner owner also joins the CA firm created with the partner. Set by onboarding only. */
  companion: { caFirmId: string; roleIds: string[] } | null;
  locale: string | null;
  tokenHash: string;
  status: InvitationDbStatus;
  expiresAt: Date;
  /** Computed by the database clock: a `pending` invitation past its expiry. */
  isExpired: boolean;
  sendCount: number;
  lastSentAt: Date;
  invitedUserId: string;
  invitedBy: string;
  acceptedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

interface InvitationSqlRow {
  id: string;
  scope_type: MembershipKind;
  company_id: string | null;
  ca_firm_id: string | null;
  partner_id: string | null;
  companion_ca_firm_id: string | null;
  companion_role_ids: string[];
  email: string;
  full_name: string;
  phone: string;
  role_ids: string[];
  locale: string | null;
  token_hash: string;
  status: InvitationDbStatus;
  expires_at: Date;
  is_expired: boolean;
  send_count: number;
  last_sent_at: Date;
  invited_user_id: string;
  invited_by: string;
  accepted_at: Date | null;
  revoked_at: Date | null;
  created_at: Date;
}

const COLUMNS = `id, scope_type, company_id, ca_firm_id, partner_id, companion_ca_firm_id, companion_role_ids, email, full_name, phone, role_ids, locale, token_hash, status,
  expires_at, (status = 'pending' AND expires_at < now()) AS is_expired, send_count, last_sent_at,
  invited_user_id, invited_by, accepted_at, revoked_at, created_at`;

function toRow(row: InvitationSqlRow): InvitationRow {
  return {
    id: row.id,
    scopeType: row.scope_type,
    scopeId: { company: row.company_id, ca_firm: row.ca_firm_id, partner: row.partner_id, platform: PLATFORM_SCOPE_KEY }[row.scope_type] as string,
    email: row.email,
    fullName: row.full_name,
    phone: row.phone,
    roleIds: row.role_ids,
    companion: row.companion_ca_firm_id ? { caFirmId: row.companion_ca_firm_id, roleIds: row.companion_role_ids } : null,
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

const SCOPE_COLUMN: Record<MembershipKind, string> = { company: 'company_id', ca_firm: 'ca_firm_id', partner: 'partner_id', platform: 'scope_type' };

export interface InsertInvitationInput {
  kind: MembershipKind;
  scopeId: string;
  email: string;
  fullName: string;
  phone: string;
  roleIds: string[];
  locale: string | null;
  tokenHash: string;
  ttlHours: number;
  invitedUserId: string;
  invitedBy: string;
  companion?: { caFirmId: string; roleIds: string[] } | undefined;
}

/** Inserts a pending invitation, or returns null when a pending one for this scope and e-mail already exists (the partial unique index). */
export async function insertInvitation(client: PoolClient, input: InsertInvitationInput): Promise<InvitationRow | null> {
  const { rows } = await client.query<InvitationSqlRow>(
    `INSERT INTO user_invitations
       (scope_type, company_id, ca_firm_id, email, full_name, phone, role_ids, locale, token_hash, expires_at, invited_user_id, invited_by,
        partner_id, companion_ca_firm_id, companion_role_ids)
     VALUES ($1, $2, $3, $4, $5, $6, $7::uuid[], $8, $9, now() + ($10::int * interval '1 hour'), $11, $12, $13, $14, $15::uuid[])
     ON CONFLICT DO NOTHING
     RETURNING ${COLUMNS}`,
    [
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
      input.kind === 'partner' ? input.scopeId : null,
      input.companion?.caFirmId ?? null,
      input.companion?.roleIds ?? [],
    ],
  );
  return rows[0] ? toRow(rows[0]) : null;
}

/** The pending (expired or not) invitation for this e-mail in this scope, if any. */
export async function findPendingByEmail(client: PoolClient, kind: MembershipKind, scopeId: string, email: string): Promise<InvitationRow | null> {
  const { rows } = await client.query<InvitationSqlRow>(
    `SELECT ${COLUMNS} FROM user_invitations WHERE ${SCOPE_COLUMN[kind]} = $1 AND lower(email) = lower($2) AND status = 'pending'`,
    [scopeId, email],
  );
  return rows[0] ? toRow(rows[0]) : null;
}

export async function hasPendingWithRole(client: PoolClient, kind: MembershipKind, scopeId: string, roleId: string): Promise<boolean> {
  const { rowCount } = await client.query(
    `SELECT 1 FROM user_invitations WHERE ${SCOPE_COLUMN[kind]} = $1 AND status = 'pending' AND expires_at > now() AND $2::uuid = ANY(role_ids) LIMIT 1`,
    [scopeId, roleId],
  );
  return (rowCount ?? 0) > 0;
}

/** One invitation of a scope, optionally locked FOR UPDATE. */
export async function findInScope(
  client: PoolClient,
  kind: MembershipKind,
  scopeId: string,
  invitationId: string,
  options: { lock?: boolean } = {},
): Promise<InvitationRow | null> {
  const { rows } = await client.query<InvitationSqlRow>(
    `SELECT ${COLUMNS} FROM user_invitations WHERE id = $1 AND ${SCOPE_COLUMN[kind]} = $2${options.lock ? ' FOR UPDATE' : ''}`,
    [invitationId, scopeId],
  );
  return rows[0] ? toRow(rows[0]) : null;
}

export interface ListInvitationsInput {
  kind: MembershipKind;
  scopeId: string;
  status: 'pending' | 'accepted' | 'revoked' | 'all';
  search: string | undefined;
  sortColumn: string;
  sortDir: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

export async function listInvitations(client: PoolClient, input: ListInvitationsInput): Promise<{ rows: InvitationRow[]; total: number }> {
  const where = [`${SCOPE_COLUMN[input.kind]} = $1`, `($2 = 'all' OR status::text = $2)`, `($3::text IS NULL OR position(lower($3) in lower(email)) > 0 OR position(lower($3) in lower(full_name)) > 0)`];
  const params = [input.scopeId, input.status, input.search ?? null];
  const { rows: counted } = await client.query<{ total: string }>(`SELECT count(*) AS total FROM user_invitations WHERE ${where.join(' AND ')}`, params);
  // `sortColumn` comes from the route's whitelist (parseSort), `sortDir` from its enum: never raw input.
  const { rows } = await client.query<InvitationSqlRow>(
    `SELECT ${COLUMNS} FROM user_invitations WHERE ${where.join(' AND ')}
      ORDER BY ${input.sortColumn} ${input.sortDir === 'asc' ? 'ASC' : 'DESC'}, id
      LIMIT $4 OFFSET $5`,
    [...params, input.pageSize, (input.page - 1) * input.pageSize],
  );
  return { rows: rows.map(toRow), total: Number(counted[0]?.total ?? 0) };
}

/** Replaces the token and restarts the lifetime (a resend). Only a pending invitation changes; returns it, or null. */
export async function rotateToken(client: PoolClient, invitationId: string, tokenHash: string, ttlHours: number): Promise<InvitationRow | null> {
  const { rows } = await client.query<InvitationSqlRow>(
    `UPDATE user_invitations
        SET token_hash = $2, expires_at = now() + ($3::int * interval '1 hour'),
            send_count = send_count + 1, last_sent_at = now(), updated_at = now()
      WHERE id = $1 AND status = 'pending'
      RETURNING ${COLUMNS}`,
    [invitationId, tokenHash, ttlHours],
  );
  return rows[0] ? toRow(rows[0]) : null;
}

export async function markRevoked(client: PoolClient, invitationId: string, revokedBy: string): Promise<InvitationRow | null> {
  const { rows } = await client.query<InvitationSqlRow>(
    `UPDATE user_invitations
        SET status = 'revoked', revoked_at = now(), revoked_by = $2, updated_at = now()
      WHERE id = $1 AND status = 'pending'
      RETURNING ${COLUMNS}`,
    [invitationId, revokedBy],
  );
  return rows[0] ? toRow(rows[0]) : null;
}

/** Single use: flips a pending invitation to accepted; false when it was not pending (a concurrent accept won). */
export async function markAccepted(client: PoolClient, invitationId: string): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE user_invitations SET status = 'accepted', accepted_at = now(), updated_at = now() WHERE id = $1 AND status = 'pending' AND expires_at >= now()`,
    [invitationId],
  );
  return rowCount === 1;
}

/** Lookup by the token's hash (a unique index), optionally locking the row for the accept transaction. */
export async function findByTokenHash(client: PoolClient, tokenHash: string, options: { lock?: boolean } = {}): Promise<InvitationRow | null> {
  const { rows } = await client.query<InvitationSqlRow>(
    `SELECT ${COLUMNS} FROM user_invitations WHERE token_hash = $1${options.lock ? ' FOR UPDATE' : ''}`,
    [tokenHash],
  );
  return rows[0] ? toRow(rows[0]) : null;
}

/** The worker's read: the invitation by id (RLS: run under a platform session). */
export async function findById(client: PoolClient, invitationId: string): Promise<InvitationRow | null> {
  const { rows } = await client.query<InvitationSqlRow>(`SELECT ${COLUMNS} FROM user_invitations WHERE id = $1`, [invitationId]);
  return rows[0] ? toRow(rows[0]) : null;
}
