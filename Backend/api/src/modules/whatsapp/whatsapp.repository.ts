import type { PoolClient } from 'pg';

import type { IncomingMessage } from './whatsapp.inbox.js';

/** SQL for the messages received by WhatsApp (0080). Platform session only. No business rules. */
export type MessageState = 'received' | 'saved' | 'duplicate' | 'asked' | 'done' | 'refused' | 'ignored' | 'failed';
export interface MessageRow {
  id: string;
  from: string | null;
  type: 'file' | 'text' | 'other';
  body: string | null;
  mediaId: string | null;
  fileName: string | null;
  userId: string | null;
  createdAt: Date;
}

/** Null when this message was already received: WhatsApp repeats a delivery it is not sure about. */
export async function insert(client: PoolClient, m: IncomingMessage): Promise<string | null> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO whatsapp_messages (provider_id, from_mobile, type, body, media_id, file_name) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (provider_id) DO NOTHING RETURNING id`,
    [m.providerId, m.from, m.type, m.body, m.mediaId, m.fileName],
  );
  return rows[0]?.id ?? null;
}

export async function findReceived(client: PoolClient, id: string): Promise<MessageRow | null> {
  const { rows } = await client.query<MessageRow>(
    `SELECT id, from_mobile AS "from", type, body, media_id AS "mediaId", file_name AS "fileName", user_id AS "userId", created_at AS "createdAt"
       FROM whatsapp_messages WHERE id = $1 AND state = 'received' FOR UPDATE`,
    [id],
  );
  return rows[0] ?? null;
}

export async function listReceived(client: PoolClient): Promise<string[]> {
  const { rows } = await client.query<{ id: string }>(`SELECT id FROM whatsapp_messages WHERE state = 'received' ORDER BY created_at LIMIT 1000`);
  return rows.map((r) => r.id);
}

/** Ends a message. The sender's number and words are not kept, except the words next to a photo that still waits for a company. */
export async function finish(client: PoolClient, id: string, to: { state: MessageState; userId?: string; companyId?: string; uploadId?: string }): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE whatsapp_messages SET state = $2, user_id = coalesce($3, user_id), company_id = $4, upload_id = $5, from_mobile = NULL, body = CASE WHEN $2 = 'asked' THEN body END
      WHERE id = $1 AND state = 'received'`,
    [id, to.state, to.userId ?? null, to.companyId ?? null, to.uploadId ?? null],
  );
  return rowCount === 1;
}

export interface Sender {
  userId: string;
  email: string;
  locale: string | null;
}
export async function findSender(client: PoolClient, by: { email: string } | { userId: string }): Promise<Sender | null> {
  const [where, value] = 'email' in by ? ['lower(email) = lower($1)', by.email] : ['id = $1::uuid', by.userId];
  const { rows } = await client.query<Sender>(`SELECT id AS "userId", email, locale FROM users WHERE ${where} AND status = 'active'`, [value]);
  return rows[0] ?? null;
}

/** The company this person last picked, if that was recent and they did not ask to change it since. */
export async function currentCompany(client: PoolClient, userId: string, hours: number): Promise<string | null> {
  const { rows } = await client.query<{ company_id: string | null }>(
    `SELECT company_id FROM whatsapp_messages WHERE user_id = $1 AND type = 'text' AND state IN ('done', 'asked') AND created_at > now() - make_interval(hours => $2)
      ORDER BY created_at DESC, id LIMIT 1`,
    [userId, hours],
  );
  return rows[0]?.company_id ?? null;
}

/** Files that waited for "which company?" go back in line. */
export async function releaseAsked(client: PoolClient, userId: string): Promise<string[]> {
  const { rows } = await client.query<{ id: string }>(
    `UPDATE whatsapp_messages SET state = 'received', answered_at = NULL WHERE user_id = $1 AND type = 'file' AND state = 'asked' AND created_at > now() - interval '6 days' RETURNING id`,
    [userId],
  );
  return rows.map((r) => r.id);
}

/**
 * The papers a short answer is about: the last run of files, which is everything saved since the text before the newest
 * file. So "sales" and then "October" both count for the same photos, and the next photos start a new run.
 */
export async function lastRun(client: PoolClient, userId: string, companyId: string): Promise<{ id: string; caption: string | null }[]> {
  const { rows } = await client.query<{ id: string; caption: string | null }>(
    `WITH newest AS (SELECT max(created_at) AS at FROM whatsapp_messages WHERE user_id = $1 AND company_id = $2 AND state = 'saved' AND created_at > now() - interval '1 day'),
          before AS (SELECT max(m.created_at) AS at FROM whatsapp_messages m, newest n WHERE m.user_id = $1 AND m.type = 'text' AND m.state = 'done' AND m.created_at < n.at)
     SELECT u.id, u.note AS caption FROM whatsapp_messages m JOIN customer_uploads u ON u.id = m.upload_id, newest n, before b
      WHERE m.user_id = $1 AND m.company_id = $2 AND m.state = 'saved' AND m.created_at > now() - interval '1 day' AND m.created_at <= n.at AND (b.at IS NULL OR m.created_at > b.at)`,
    [userId, companyId],
  );
  return rows;
}

export interface Unanswered {
  id: string;
  type: MessageRow['type'];
  state: MessageState;
  companyId: string | null;
  companyName: string | null;
  kind: string | null;
  period: string | null;
}
/** What happened to this person's files since our last answer. */
export async function listUnanswered(client: PoolClient, userId: string): Promise<Unanswered[]> {
  const { rows } = await client.query<Unanswered>(
    `SELECT m.id, m.type, m.state, m.company_id AS "companyId", c.name AS "companyName", u.kind, u.period
       FROM whatsapp_messages m LEFT JOIN companies c ON c.id = m.company_id LEFT JOIN customer_uploads u ON u.id = m.upload_id
      WHERE m.user_id = $1 AND m.answered_at IS NULL AND m.type <> 'text' AND m.state <> 'received' AND m.created_at > now() - interval '1 day'
      ORDER BY m.created_at, m.id`,
    [userId],
  );
  return rows;
}
export async function markAnswered(client: PoolClient, ids: string[]): Promise<void> {
  await client.query('UPDATE whatsapp_messages SET answered_at = now() WHERE id = ANY($1::uuid[])', [ids]);
}
