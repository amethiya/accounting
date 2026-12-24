import type { ClientRequestLinkSummary } from '@books/shared';
import type { PoolClient } from 'pg';

import type { ClientRequestMessageRow, ClientRequestRow } from './client-requests.types.js';

/**
 * T-1801 - SQL only; no business rules (HANDOFF section 3.1). Every statement is scoped by `company_id`
 * (HANDOFF rule 8) on top of RLS. Only the `client-requests` module touches these tables.
 */

interface RequestDbRow {
  id: string;
  company_id: string;
  seq: number;
  kind: ClientRequestRow['kind'];
  status: ClientRequestRow['status'];
  waiting_on: ClientRequestRow['waitingOn'];
  raised_side: ClientRequestRow['raisedSide'];
  ca_firm_id: string;
  title: string;
  priority: ClientRequestRow['priority'];
  due_on: string | null;
  overdue: boolean;
  period_label: string | null;
  link_type: string | null;
  link_id: string | null;
  linked_summary: ClientRequestLinkSummary | null;
  last_message_at: Date;
  last_shared_message_at: Date;
  shared_message_count: number;
  all_message_count: number;
  file_count: number;
  last_actor_side: ClientRequestRow['lastActorSide'];
  version: number;
  created_by: string;
  created_at: Date;
}

const TODAY_IST = `(now() AT TIME ZONE 'Asia/Kolkata')::date`;

/** `r.` aliased columns. `all_message_count` counts message rows (not events) of both visibilities. */
const COLUMNS = `r.id, r.company_id, r.seq, r.kind, r.status, r.waiting_on, r.raised_side, r.ca_firm_id, r.title, r.priority,
  r.due_on::text AS due_on,
  (r.status = 'open' AND r.due_on IS NOT NULL AND r.due_on < ${TODAY_IST}) AS overdue,
  r.period_label, r.link_type, r.link_id, r.linked_summary, r.last_message_at, r.last_shared_message_at,
  r.shared_message_count,
  (SELECT count(*)::int FROM client_request_messages m WHERE m.company_id = r.company_id AND m.request_id = r.id AND m.kind = 'message') AS all_message_count,
  r.file_count, r.last_actor_side, r.version, r.created_by, r.created_at`;

const toRequest = (r: RequestDbRow): ClientRequestRow => ({
  id: r.id,
  companyId: r.company_id,
  seq: r.seq,
  kind: r.kind,
  status: r.status,
  waitingOn: r.waiting_on,
  raisedSide: r.raised_side,
  caFirmId: r.ca_firm_id,
  title: r.title,
  priority: r.priority,
  dueOn: r.due_on,
  overdue: r.overdue,
  periodLabel: r.period_label,
  linkType: r.link_type,
  linkId: r.link_id,
  linkedSummary: r.linked_summary,
  lastMessageAt: r.last_message_at.toISOString(),
  lastSharedMessageAt: r.last_shared_message_at.toISOString(),
  sharedMessageCount: r.shared_message_count,
  allMessageCount: r.all_message_count,
  fileCount: r.file_count,
  lastActorSide: r.last_actor_side,
  version: r.version,
  createdBy: r.created_by,
  createdAt: r.created_at.toISOString(),
});

/** Today in the company's calendar (Asia/Kolkata, as the other modules). */
export async function today(client: PoolClient): Promise<string> {
  const { rows } = await client.query<{ d: string }>(`SELECT ${TODAY_IST}::text AS d`);
  return rows[0]!.d;
}

/** Serialises numbering per company: a plain counter, not the gapless FY series (D11). Released at COMMIT. */
export async function lockNumbering(client: PoolClient, companyId: string): Promise<void> {
  await client.query(`SELECT pg_advisory_xact_lock(hashtext('client_requests'), hashtext($1))`, [companyId]);
}

export async function nextSeq(client: PoolClient, companyId: string): Promise<number> {
  const { rows } = await client.query<{ n: number }>(`SELECT COALESCE(MAX(seq), 0)::int + 1 AS n FROM client_requests WHERE company_id = $1`, [companyId]);
  return rows[0]!.n;
}

export interface NewRequest {
  companyId: string;
  seq: number;
  kind: ClientRequestRow['kind'];
  waitingOn: ClientRequestRow['waitingOn'];
  raisedSide: ClientRequestRow['raisedSide'];
  caFirmId: string;
  title: string;
  priority: ClientRequestRow['priority'];
  dueOn: string | null;
  periodLabel: string | null;
  linkType: string | null;
  linkId: string | null;
  linkedSummary: ClientRequestLinkSummary | null;
  createdBy: string;
}

export async function insertRequest(client: PoolClient, n: NewRequest): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO client_requests (company_id, seq, kind, waiting_on, raised_side, ca_firm_id, title, priority, due_on, period_label,
        link_type, link_id, linked_summary, last_actor_side, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$5,$14)
     RETURNING id`,
    [
      n.companyId,
      n.seq,
      n.kind,
      n.waitingOn,
      n.raisedSide,
      n.caFirmId,
      n.title,
      n.priority,
      n.dueOn,
      n.periodLabel,
      n.linkType,
      n.linkId,
      n.linkedSummary === null ? null : JSON.stringify(n.linkedSummary),
      n.createdBy,
    ],
  );
  return rows[0]!.id;
}

export async function findById(client: PoolClient, companyId: string, id: string, forUpdate = false): Promise<ClientRequestRow | null> {
  // The row lock is taken on its own statement: the read below carries a message-count subquery, which FOR UPDATE does not allow.
  if (forUpdate) await client.query(`SELECT 1 FROM client_requests WHERE company_id = $1 AND id = $2 FOR UPDATE`, [companyId, id]);
  const { rows } = await client.query<RequestDbRow>(`SELECT ${COLUMNS} FROM client_requests r WHERE r.company_id = $1 AND r.id = $2`, [companyId, id]);
  return rows[0] ? toRequest(rows[0]) : null;
}

export interface ListFilter {
  /** Link types the caller may see; a linked request of any other type is excluded (D6). */
  visibleLinkTypes: string[];
  statuses: string[];
  kinds?: string[];
  waitingOn?: 'client' | 'practice';
  overdue?: boolean;
  search?: string;
}

export type SortKey = 'lastActivity:desc' | 'dueOn:asc' | 'createdAt:desc';

function where(companyId: string, f: ListFilter): { sql: string; params: unknown[] } {
  const params: unknown[] = [companyId, f.visibleLinkTypes];
  const parts = ['r.company_id = $1', '(r.link_type IS NULL OR r.link_type = ANY($2::text[]))'];
  const add = (sql: string, v: unknown): void => {
    params.push(v);
    parts.push(sql.replace('?', `$${params.length}`));
  };
  if (f.statuses.length) add('r.status = ANY(?::text[])', f.statuses);
  if (f.kinds?.length) add('r.kind = ANY(?::text[])', f.kinds);
  if (f.waitingOn) {
    parts.push(`r.status = 'open'`);
    add('r.waiting_on = ?', f.waitingOn);
  }
  if (f.overdue) parts.push(`(r.status = 'open' AND r.due_on IS NOT NULL AND r.due_on < ${TODAY_IST})`);
  if (f.search) {
    const like = `%${f.search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    params.push(like);
    const p = `$${params.length}`;
    parts.push(`(r.title ILIKE ${p} OR ('REQ-' || r.seq::text) ILIKE ${p} OR (r.linked_summary->>'number') ILIKE ${p})`);
  }
  return { sql: parts.join(' AND '), params };
}

export async function list(
  client: PoolClient,
  companyId: string,
  f: ListFilter,
  sort: SortKey,
  practiceSide: boolean,
  page: number,
  pageSize: number,
): Promise<{ rows: ClientRequestRow[]; total: number }> {
  const w = where(companyId, f);
  const activity = practiceSide ? 'r.last_message_at' : 'r.last_shared_message_at';
  const order =
    sort === 'dueOn:asc' ? 'r.due_on ASC NULLS LAST, r.seq DESC' : sort === 'createdAt:desc' ? 'r.created_at DESC, r.seq DESC' : `${activity} DESC, r.seq DESC`;
  const total = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM client_requests r WHERE ${w.sql}`, w.params);
  const { rows } = await client.query<RequestDbRow>(
    `SELECT ${COLUMNS} FROM client_requests r WHERE ${w.sql} ORDER BY ${order} LIMIT $${w.params.length + 1} OFFSET $${w.params.length + 2}`,
    [...w.params, pageSize, (page - 1) * pageSize],
  );
  return { rows: rows.map(toRequest), total: total.rows[0]!.n };
}

export async function counts(
  client: PoolClient,
  companyId: string,
  visibleLinkTypes: string[],
  side: 'client' | 'practice',
): Promise<{ waitingOnMe: number; waitingOnOther: number; overdue: number; resolvedLast30: number }> {
  const { rows } = await client.query<{ me: number; other: number; overdue: number; resolved: number }>(
    `SELECT
       count(*) FILTER (WHERE status = 'open' AND waiting_on = $3)::int AS me,
       count(*) FILTER (WHERE status = 'open' AND waiting_on <> $3)::int AS other,
       count(*) FILTER (WHERE status = 'open' AND due_on IS NOT NULL AND due_on < ${TODAY_IST})::int AS overdue,
       count(*) FILTER (WHERE status = 'resolved' AND resolved_at >= now() - interval '30 days')::int AS resolved
     FROM client_requests
     WHERE company_id = $1 AND (link_type IS NULL OR link_type = ANY($2::text[]))`,
    [companyId, visibleLinkTypes, side],
  );
  const r = rows[0]!;
  return { waitingOnMe: r.me, waitingOnOther: r.other, overdue: r.overdue, resolvedLast30: r.resolved };
}

export interface RequestPatch {
  title?: string;
  priority?: string;
  /** `null` clears the date; undefined leaves it. */
  dueOn?: string | null;
  status?: 'open' | 'resolved' | 'cancelled';
  waitingOn?: 'client' | 'practice';
  resolved?: { by: string } | 'clear';
  cancelled?: { by: string };
  /** A shared message or an event: bumps the shared activity columns and the actor side. */
  sharedActivity?: { side: 'client' | 'practice'; countsAsMessage: boolean };
  /** An internal note: moves only the practice-side activity time. */
  internalActivity?: boolean;
  /** T-1802: live shared files added (positive) or removed (negative). */
  fileCountDelta?: number;
  /** Bump `version` (every change a client can see). */
  bumpVersion: boolean;
}

export async function patch(client: PoolClient, companyId: string, id: string, p: RequestPatch): Promise<void> {
  const sets: string[] = ['updated_at = now()'];
  const params: unknown[] = [companyId, id];
  const set = (col: string, v: unknown): void => {
    params.push(v);
    sets.push(`${col} = $${params.length}`);
  };
  if (p.title !== undefined) set('title', p.title);
  if (p.priority !== undefined) set('priority', p.priority);
  if (p.dueOn !== undefined) set('due_on', p.dueOn);
  if (p.status !== undefined) set('status', p.status);
  if (p.waitingOn !== undefined) set('waiting_on', p.waitingOn);
  if (p.resolved === 'clear') sets.push('resolved_at = NULL', 'resolved_by = NULL');
  else if (p.resolved) {
    sets.push('resolved_at = now()');
    set('resolved_by', p.resolved.by);
  }
  if (p.cancelled) {
    sets.push('cancelled_at = now()');
    set('cancelled_by', p.cancelled.by);
  }
  if (p.sharedActivity) {
    sets.push('last_message_at = now()', 'last_shared_message_at = now()');
    set('last_actor_side', p.sharedActivity.side);
    if (p.sharedActivity.countsAsMessage) sets.push('shared_message_count = shared_message_count + 1');
  }
  if (p.internalActivity) sets.push('last_message_at = now()');
  if (p.fileCountDelta) {
    params.push(p.fileCountDelta);
    sets.push(`file_count = GREATEST(file_count + $${params.length}::int, 0)`);
  }
  if (p.bumpVersion) sets.push('version = version + 1');
  await client.query(`UPDATE client_requests SET ${sets.join(', ')} WHERE company_id = $1 AND id = $2`, params);
}

// ------------------------------------------------------------------ messages

interface MessageDbRow {
  id: string;
  request_id: string;
  kind: 'message' | 'event';
  event: ClientRequestMessageRow['event'];
  visibility: 'shared' | 'internal';
  body: string | null;
  author_id: string;
  author_side: ClientRequestMessageRow['authorSide'];
  author_via_type: string;
  author_via_id: string | null;
  created_at: Date;
}

const MESSAGE_COLUMNS = 'id, request_id, kind, event, visibility, body, author_id, author_side, author_via_type, author_via_id, created_at';

const toMessage = (r: MessageDbRow): ClientRequestMessageRow => ({
  id: r.id,
  requestId: r.request_id,
  kind: r.kind,
  event: r.event,
  visibility: r.visibility,
  body: r.body,
  authorId: r.author_id,
  authorSide: r.author_side,
  viaType: r.author_via_type,
  viaId: r.author_via_id,
  at: r.created_at.toISOString(),
});

export interface NewMessage {
  companyId: string;
  requestId: string;
  kind: 'message' | 'event';
  event: ClientRequestMessageRow['event'];
  visibility: 'shared' | 'internal';
  body: string | null;
  authorId: string;
  authorSide: 'client' | 'practice';
  viaType: string;
  viaId: string | null;
  /** T-1802: set in the INSERT (the thread is append-only); lets a message carry files and no text. */
  hasFiles?: boolean;
}

export async function insertMessage(client: PoolClient, m: NewMessage): Promise<ClientRequestMessageRow> {
  const { rows } = await client.query<MessageDbRow>(
    `INSERT INTO client_request_messages (company_id, request_id, kind, event, visibility, body, author_id, author_side, author_via_type, author_via_id, has_files, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11, clock_timestamp()) RETURNING ${MESSAGE_COLUMNS}`,
    [m.companyId, m.requestId, m.kind, m.event, m.visibility, m.body, m.authorId, m.authorSide, m.viaType, m.viaId, m.hasFiles ?? false],
  );
  return toMessage(rows[0]!);
}

export async function listMessages(client: PoolClient, companyId: string, requestId: string, includeInternal: boolean): Promise<ClientRequestMessageRow[]> {
  const { rows } = await client.query<MessageDbRow>(
    `SELECT ${MESSAGE_COLUMNS} FROM client_request_messages
      WHERE company_id = $1 AND request_id = $2 AND ($3 OR visibility = 'shared')
      ORDER BY created_at, id`,
    [companyId, requestId, includeInternal],
  );
  return rows.map(toMessage);
}

/** One batch for a page: who raised each request (the `raised` event row). */
export async function listRaisedEvents(
  client: PoolClient,
  companyId: string,
  requestIds: string[],
): Promise<{ requestId: string; authorId: string; viaType: string; viaId: string | null }[]> {
  if (requestIds.length === 0) return [];
  const { rows } = await client.query<{ request_id: string; author_id: string; author_via_type: string; author_via_id: string | null }>(
    `SELECT request_id, author_id, author_via_type, author_via_id FROM client_request_messages
      WHERE company_id = $1 AND request_id = ANY($2::uuid[]) AND kind = 'event' AND event = 'raised'`,
    [companyId, requestIds],
  );
  return rows.map((r) => ({ requestId: r.request_id, authorId: r.author_id, viaType: r.author_via_type, viaId: r.author_via_id }));
}

// ------------------------------------------------------------ T-1804 home reads

/** Open requests waiting on `side`: overdue first, then `due_on` (nulls last), then the newest activity. */
export async function topWaiting(
  client: PoolClient,
  companyId: string,
  visibleLinkTypes: string[],
  side: 'client' | 'practice',
  limit: number,
): Promise<ClientRequestRow[]> {
  const activity = side === 'practice' ? 'r.last_message_at' : 'r.last_shared_message_at';
  const { rows } = await client.query<RequestDbRow>(
    `SELECT ${COLUMNS} FROM client_requests r
      WHERE r.company_id = $1 AND (r.link_type IS NULL OR r.link_type = ANY($2::text[])) AND r.status = 'open' AND r.waiting_on = $3
      ORDER BY (r.due_on IS NOT NULL AND r.due_on < ${TODAY_IST}) DESC, r.due_on ASC NULLS LAST, ${activity} DESC, r.seq DESC
      LIMIT $4`,
    [companyId, visibleLinkTypes, side, limit],
  );
  return rows.map(toRequest);
}

export interface ThreadEntryRow {
  requestId: string;
  seq: number;
  title: string;
  kind: 'message' | 'event';
  event: ClientRequestMessageRow['event'];
  authorId: string;
  viaType: string;
  viaId: string | null;
  at: string;
}

/**
 * Shared thread entries written by `authorSide` in the last `days` days, newest first, on requests whose link type the
 * caller may see. Internal notes are never selected (D4).
 */
export async function recentSharedEntries(
  client: PoolClient,
  companyId: string,
  visibleLinkTypes: string[],
  authorSide: 'client' | 'practice',
  days: number,
  limit: number,
): Promise<ThreadEntryRow[]> {
  const { rows } = await client.query<{
    request_id: string;
    seq: number;
    title: string;
    kind: 'message' | 'event';
    event: ClientRequestMessageRow['event'];
    author_id: string;
    author_via_type: string;
    author_via_id: string | null;
    created_at: Date;
  }>(
    `SELECT m.request_id, r.seq, r.title, m.kind, m.event, m.author_id, m.author_via_type, m.author_via_id, m.created_at
       FROM client_request_messages m
       JOIN client_requests r ON r.company_id = m.company_id AND r.id = m.request_id
      WHERE m.company_id = $1 AND m.visibility = 'shared' AND m.author_side = $3
        AND m.created_at >= now() - ($4::int * interval '1 day')
        AND (r.link_type IS NULL OR r.link_type = ANY($2::text[]))
      ORDER BY m.created_at DESC, m.id DESC LIMIT $5`,
    [companyId, visibleLinkTypes, authorSide, days, limit],
  );
  return rows.map((r) => ({
    requestId: r.request_id,
    seq: r.seq,
    title: r.title,
    kind: r.kind,
    event: r.event,
    authorId: r.author_id,
    viaType: r.author_via_type,
    viaId: r.author_via_id,
    at: r.created_at.toISOString(),
  }));
}

/** T-2601: open requests due in `from`..`to` (inclusive). */
export async function listOpenDueBetween(client: PoolClient, companyId: string, from: string, to: string): Promise<ClientRequestRow[]> {
  const { rows } = await client.query<RequestDbRow>(
    `SELECT ${COLUMNS} FROM client_requests r
      WHERE r.company_id = $1 AND r.status = 'open' AND r.due_on BETWEEN $2::date AND $3::date ORDER BY r.due_on, r.seq`,
    [companyId, from, to],
  );
  return rows.map(toRequest);
}
