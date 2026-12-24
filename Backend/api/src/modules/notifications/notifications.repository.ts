import type { NotificationChannels, NotificationKind, NotificationLink, NotificationParams, NotificationTopic } from '@books/shared';
import type { PoolClient } from 'pg';

import type { AlertDraft, AlertRow } from './notifications.types.js';

/** SQL for `notifications` and `notification_preferences` (T-2601). Every user read names the user on top of forced RLS. */

interface Raw {
  id: string;
  user_id: string;
  company_id: string | null;
  ca_firm_id: string | null;
  kind: NotificationKind;
  params: NotificationParams;
  link: NotificationLink;
  created_at: Date;
  read_at: Date | null;
}

const COLUMNS = 'id, user_id, company_id, ca_firm_id, kind, params, link, created_at, read_at';
const COLLAPSE_WINDOW = '10 minutes';

const toRow = (r: Raw): AlertRow => ({
  id: r.id,
  userId: r.user_id,
  companyId: r.company_id,
  caFirmId: r.ca_firm_id,
  kind: r.kind,
  params: r.params,
  link: r.link,
  createdAt: r.created_at.toISOString(),
  readAt: r.read_at?.toISOString() ?? null,
});

/** Inserts one alert; null when it is a repeat. Platform session. */
export async function insert(client: PoolClient, d: AlertDraft, channels: NotificationChannels, push: boolean): Promise<string | null> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO notifications (user_id, company_id, ca_firm_id, kind, entity_id, params, link, dedupe_key, in_app, email_status, push_status)
     SELECT $1::uuid, $2::uuid, $3::uuid, $4::text, $5::uuid, $6::jsonb, $7::jsonb, $8, $9, $10,
            CASE WHEN $12::boolean AND EXISTS (SELECT 1 FROM phone_devices p WHERE p.user_id = $1::uuid) THEN 'queued' ELSE 'none' END
      WHERE NOT ($11::boolean AND EXISTS (
        SELECT 1 FROM notifications n
         WHERE n.user_id = $1::uuid AND n.kind = $4::text AND n.entity_id = $5::uuid AND n.created_at > now() - interval '${COLLAPSE_WINDOW}'))
     ON CONFLICT (user_id, dedupe_key) DO NOTHING
     RETURNING id`,
    [d.userId, d.companyId, d.caFirmId, d.kind, d.entityId, JSON.stringify(d.params), JSON.stringify(d.link), d.dedupeKey, channels.inApp, channels.email ? 'queued' : 'none', d.collapse ?? false, push],
  );
  return rows[0]?.id ?? null;
}

// ------------------------------------------------------------------- the user's own list

/** The companies and firms the user's alerts are about, so the service can drop those they can no longer open. */
export async function scopesOf(client: PoolClient, userId: string, unreadOnly: boolean): Promise<{ companyIds: string[]; firmIds: string[] }> {
  const { rows } = await client.query<{ company_id: string | null; ca_firm_id: string | null }>(
    `SELECT DISTINCT company_id, ca_firm_id FROM notifications WHERE user_id = $1 AND in_app ${unreadOnly ? 'AND read_at IS NULL' : ''}`,
    [userId],
  );
  return {
    companyIds: [...new Set(rows.flatMap((r) => (r.company_id ? [r.company_id] : [])))],
    firmIds: [...new Set(rows.flatMap((r) => (r.ca_firm_id ? [r.ca_firm_id] : [])))],
  };
}

export interface Reach {
  companyIds: string[];
  firmIds: string[];
}

const VISIBLE = `user_id = $1 AND in_app
  AND (company_id IS NULL OR company_id = ANY($2::uuid[]))
  AND (ca_firm_id IS NULL OR ca_firm_id = ANY($3::uuid[]))`;

export async function list(client: PoolClient, userId: string, reach: Reach, unread: boolean, page: number, pageSize: number): Promise<{ rows: AlertRow[]; total: number }> {
  const where = `${VISIBLE} ${unread ? 'AND read_at IS NULL' : ''}`;
  const base = [userId, reach.companyIds, reach.firmIds];
  const count = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM notifications WHERE ${where}`, base);
  const { rows } = await client.query<Raw>(`SELECT ${COLUMNS} FROM notifications WHERE ${where} ORDER BY created_at DESC, id LIMIT $4 OFFSET $5`, [
    ...base,
    pageSize,
    (page - 1) * pageSize,
  ]);
  return { rows: rows.map(toRow), total: count.rows[0]!.n };
}

export async function countUnread(client: PoolClient, userId: string, reach: Reach): Promise<number> {
  const { rows } = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM notifications WHERE ${VISIBLE} AND read_at IS NULL`, [userId, reach.companyIds, reach.firmIds]);
  return rows[0]!.n;
}

export async function findVisible(client: PoolClient, userId: string, id: string): Promise<AlertRow | null> {
  const { rows } = await client.query<Raw>(`SELECT ${COLUMNS} FROM notifications WHERE user_id = $1 AND id = $2`, [userId, id]);
  return rows[0] ? toRow(rows[0]) : null;
}

export async function markRead(client: PoolClient, userId: string, id: string | null): Promise<void> {
  await client.query(`UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL AND ($2::uuid IS NULL OR id = $2::uuid)`, [userId, id]);
}

// ------------------------------------------------------------------- preferences

export async function preferencesOf(client: PoolClient, userIds: string[]): Promise<Map<string, Map<NotificationTopic, NotificationChannels>>> {
  const { rows } = await client.query<{ user_id: string; topic: NotificationTopic; in_app: boolean; email: boolean }>(
    `SELECT user_id, topic, in_app, email FROM notification_preferences WHERE user_id = ANY($1::uuid[])`,
    [userIds],
  );
  const out = new Map<string, Map<NotificationTopic, NotificationChannels>>();
  for (const r of rows) {
    const mine = out.get(r.user_id) ?? new Map<NotificationTopic, NotificationChannels>();
    mine.set(r.topic, { inApp: r.in_app, email: r.email });
    out.set(r.user_id, mine);
  }
  return out;
}

export async function savePreference(client: PoolClient, userId: string, topic: NotificationTopic, c: NotificationChannels): Promise<void> {
  await client.query(
    `INSERT INTO notification_preferences (user_id, topic, in_app, email) VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, topic) DO UPDATE SET in_app = excluded.in_app, email = excluded.email, updated_at = now()`,
    [userId, topic, c.inApp, c.email],
  );
}

// ------------------------------------------------------------------- email copies (platform session)

/** Alerts still waiting for their email, oldest first. `ids` limits to those; otherwise every one from the last three days. */
export async function lockQueuedEmails(client: PoolClient, ids: string[]): Promise<AlertRow[]> {
  const { rows } = await client.query<Raw>(
    `SELECT ${COLUMNS} FROM notifications WHERE id = ANY($1::uuid[]) AND email_status = 'queued' ORDER BY created_at, id FOR UPDATE SKIP LOCKED`,
    [ids],
  );
  return rows.map(toRow);
}

export async function listQueuedEmailIds(client: PoolClient): Promise<{ id: string; userId: string; kind: NotificationKind }[]> {
  const { rows } = await client.query<{ id: string; user_id: string; kind: NotificationKind }>(
    `SELECT id, user_id, kind FROM notifications WHERE email_status = 'queued' AND created_at > now() - interval '3 days' ORDER BY created_at, id`,
  );
  return rows.map((r) => ({ id: r.id, userId: r.user_id, kind: r.kind }));
}

export async function setEmailStatus(client: PoolClient, ids: string[], status: 'sent' | 'skipped' | 'failed'): Promise<void> {
  await client.query(`UPDATE notifications SET email_status = $2 WHERE id = ANY($1::uuid[]) AND email_status = 'queued'`, [ids, status]);
}

export interface Addressee {
  email: string;
  fullName: string;
  locale: string | null;
  active: boolean;
}

export async function findAddressee(client: PoolClient, userId: string): Promise<Addressee | null> {
  const { rows } = await client.query<{ email: string; full_name: string; locale: string | null; status: string }>(
    `SELECT email, full_name, locale, status::text AS status FROM users WHERE id = $1`,
    [userId],
  );
  const r = rows[0];
  return r ? { email: r.email, fullName: r.full_name, locale: r.locale, active: r.status === 'active' } : null;
}

// ------------------------------------------------------------------- phones

export interface Phone {
  token: string;
  platform: 'android' | 'ios';
  locale: 'en' | 'hi';
}

/** Platform session: a phone that changed hands takes its address along, and only a platform session can move it. */
export async function savePhone(client: PoolClient, userId: string, sessionId: string, p: Phone): Promise<void> {
  await client.query(
    `DELETE FROM phone_devices p USING user_sessions s
      WHERE s.id = p.session_id AND p.session_id <> $2 AND (p.token = $1 OR (p.user_id = $3 AND (s.revoked_at IS NOT NULL OR s.expires_at < now())))`,
    [p.token, sessionId, userId],
  );
  await client.query(
    `INSERT INTO phone_devices (session_id, user_id, token, platform, locale) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (session_id) DO UPDATE SET token = excluded.token, platform = excluded.platform, locale = excluded.locale, updated_at = now()`,
    [sessionId, userId, p.token, p.platform, p.locale],
  );
}

export async function removePhone(client: PoolClient, sessionId: string): Promise<void> {
  await client.query('DELETE FROM phone_devices WHERE session_id = $1', [sessionId]);
}

export async function removePhones(client: PoolClient, tokens: string[]): Promise<void> {
  await client.query('DELETE FROM phone_devices WHERE token = ANY($1::text[])', [tokens]);
}

/** The person's phones that are still signed in. */
export async function phonesOf(client: PoolClient, userId: string): Promise<{ token: string; locale: string }[]> {
  const { rows } = await client.query<{ token: string; locale: string }>(
    `SELECT p.token, p.locale FROM phone_devices p JOIN user_sessions s ON s.id = p.session_id JOIN users u ON u.id = p.user_id
      WHERE p.user_id = $1 AND s.revoked_at IS NULL AND s.expires_at > now() AND u.status = 'active'`,
    [userId],
  );
  return rows;
}

/** An alert older than a day is no news on a phone; it is still in the list. */
export async function usersWithQueuedPushes(client: PoolClient): Promise<string[]> {
  const { rows } = await client.query<{ user_id: string }>(`SELECT DISTINCT user_id FROM notifications WHERE push_status = 'queued' AND created_at > now() - interval '1 day'`);
  return rows.map((r) => r.user_id);
}

export async function lockQueuedPushes(client: PoolClient, userId: string): Promise<AlertRow[]> {
  const { rows } = await client.query<Raw>(
    `SELECT ${COLUMNS} FROM notifications WHERE user_id = $1 AND push_status = 'queued' AND created_at > now() - interval '1 day' ORDER BY created_at, id FOR UPDATE SKIP LOCKED`,
    [userId],
  );
  return rows.map(toRow);
}

export async function setPushStatus(client: PoolClient, ids: string[], status: 'sent' | 'skipped'): Promise<void> {
  await client.query(`UPDATE notifications SET push_status = $2 WHERE id = ANY($1::uuid[]) AND push_status = 'queued'`, [ids, status]);
}

/** Alerts are a convenience, not a record (the audit log is): old ones are removed. */
export async function purgeOlderThan(client: PoolClient, days: number): Promise<number> {
  const res = await client.query(`DELETE FROM notifications WHERE created_at < now() - make_interval(days => $1)`, [days]);
  return res.rowCount ?? 0;
}
