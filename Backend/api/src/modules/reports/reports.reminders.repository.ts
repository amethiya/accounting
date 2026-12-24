import type { ReminderSnapshot, ReminderStatus } from '@books/shared';
import type { PoolClient } from 'pg';

/**
 * `payment_reminders` SQL (T-1712 D5). Every statement carries an explicit company on top of forced RLS. Rows are
 * inserted and their delivery status moves `queued` -> `sent` | `failed`; nothing else is ever updated and nothing
 * is ever deleted (a correspondence record).
 */

export interface ReminderRow {
  id: string;
  companyId: string;
  partyId: string;
  recipients: string[];
  subject: string;
  body: string;
  includeOpenItems: boolean;
  openItemsSnapshot: ReminderSnapshot | null;
  totalDue: string;
  status: ReminderStatus;
  failureCode: string | null;
  createdBy: string;
  createdAt: Date;
  sentAt: Date | null;
}

interface Raw {
  id: string;
  company_id: string;
  party_id: string;
  recipients: string[];
  subject: string;
  body: string;
  include_open_items: boolean;
  open_items_snapshot: ReminderSnapshot | null;
  total_due: string;
  status: ReminderStatus;
  failure_code: string | null;
  created_by: string;
  created_at: Date;
  sent_at: Date | null;
}

const COLUMNS = `id, company_id, party_id, recipients, subject, body, include_open_items, open_items_snapshot,
  total_due::text AS total_due, status, failure_code, created_by, created_at, sent_at`;

const toRow = (r: Raw): ReminderRow => ({
  id: r.id,
  companyId: r.company_id,
  partyId: r.party_id,
  recipients: r.recipients,
  subject: r.subject,
  body: r.body,
  includeOpenItems: r.include_open_items,
  openItemsSnapshot: r.open_items_snapshot,
  totalDue: r.total_due,
  status: r.status,
  failureCode: r.failure_code,
  createdBy: r.created_by,
  createdAt: r.created_at,
  sentAt: r.sent_at,
});

export interface InsertReminder {
  companyId: string;
  partyId: string;
  recipients: string[];
  subject: string;
  body: string;
  includeOpenItems: boolean;
  openItemsSnapshot: ReminderSnapshot | null;
  totalDue: string;
  createdBy: string;
}

export async function insert(client: PoolClient, input: InsertReminder): Promise<ReminderRow> {
  const { rows } = await client.query<Raw>(
    `INSERT INTO payment_reminders (company_id, party_id, recipients, subject, body, include_open_items, open_items_snapshot, total_due, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)
     RETURNING ${COLUMNS}`,
    [
      input.companyId,
      input.partyId,
      input.recipients,
      input.subject,
      input.body,
      input.includeOpenItems,
      input.openItemsSnapshot === null ? null : JSON.stringify(input.openItemsSnapshot),
      input.totalDue,
      input.createdBy,
    ],
  );
  return toRow(rows[0]!);
}

export async function findById(client: PoolClient, companyId: string, id: string): Promise<ReminderRow | null> {
  const { rows } = await client.query<Raw>(`SELECT ${COLUMNS} FROM payment_reminders WHERE company_id = $1 AND id = $2`, [companyId, id]);
  return rows[0] ? toRow(rows[0]) : null;
}

export interface ReminderFilter {
  partyId?: string | undefined;
  status?: ReminderStatus | undefined;
  /** Inclusive IST calendar dates. */
  from?: string | undefined;
  to?: string | undefined;
}

export async function list(
  client: PoolClient,
  companyId: string,
  filter: ReminderFilter,
  page: number,
  pageSize: number,
): Promise<{ rows: ReminderRow[]; total: number }> {
  const where = ['company_id = $1'];
  const params: unknown[] = [companyId];
  const add = (sql: string, value: unknown): void => {
    params.push(value);
    where.push(sql.replace('?', `$${params.length}`));
  };
  if (filter.partyId) add('party_id = ?', filter.partyId);
  if (filter.status) add('status = ?', filter.status);
  if (filter.from) add(`(created_at AT TIME ZONE 'Asia/Kolkata')::date >= ?::date`, filter.from);
  if (filter.to) add(`(created_at AT TIME ZONE 'Asia/Kolkata')::date <= ?::date`, filter.to);
  const clause = where.join(' AND ');
  const count = await client.query<{ n: string }>(`SELECT count(*)::text AS n FROM payment_reminders WHERE ${clause}`, params);
  const { rows } = await client.query<Raw>(
    `SELECT ${COLUMNS} FROM payment_reminders WHERE ${clause}
     ORDER BY created_at DESC, id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, (page - 1) * pageSize],
  );
  return { rows: rows.map(toRow), total: Number(count.rows[0]!.n) };
}

/** The latest reminder that was actually sent to the party (D10, preview). */
export async function lastSentAt(client: PoolClient, companyId: string, partyId: string): Promise<Date | null> {
  const { rows } = await client.query<{ sent_at: Date }>(
    `SELECT sent_at FROM payment_reminders WHERE company_id = $1 AND party_id = $2 AND status = 'sent' ORDER BY sent_at DESC LIMIT 1`,
    [companyId, partyId],
  );
  return rows[0]?.sent_at ?? null;
}

/** D6: the latest queued or sent reminder of the party created on the IST date `today` (failed ones do not count). */
export async function latestActiveOn(client: PoolClient, companyId: string, partyId: string, today: string): Promise<Date | null> {
  const { rows } = await client.query<{ at: Date }>(
    `SELECT coalesce(sent_at, created_at) AS at FROM payment_reminders
      WHERE company_id = $1 AND party_id = $2 AND status IN ('queued', 'sent')
        AND (created_at AT TIME ZONE 'Asia/Kolkata')::date = $3::date
      ORDER BY created_at DESC LIMIT 1`,
    [companyId, partyId, today],
  );
  return rows[0]?.at ?? null;
}

/** D6: how many reminders the company queued in the last hour, and the oldest of them (for the retry hint). */
export async function hourlyUsage(client: PoolClient, companyId: string): Promise<{ count: number; oldest: Date | null }> {
  const { rows } = await client.query<{ n: string; oldest: Date | null }>(
    `SELECT count(*)::text AS n, min(created_at) AS oldest FROM payment_reminders
      WHERE company_id = $1 AND created_at > now() - interval '1 hour'`,
    [companyId],
  );
  return { count: Number(rows[0]!.n), oldest: rows[0]!.oldest };
}

/** D10: the latest `sent` time per party, for the party rows of the receivables report. */
export async function lastSentByParty(client: PoolClient, companyId: string, partyIds: string[]): Promise<Map<string, Date>> {
  if (partyIds.length === 0) return new Map();
  const { rows } = await client.query<{ party_id: string; at: Date }>(
    `SELECT party_id, max(sent_at) AS at FROM payment_reminders
      WHERE company_id = $1 AND party_id = ANY($2::uuid[]) AND status = 'sent' GROUP BY party_id`,
    [companyId, partyIds],
  );
  return new Map(rows.map((r) => [r.party_id, r.at]));
}

/** Worker: only a `queued` row moves. Returns whether this call moved it. */
export async function markSent(client: PoolClient, companyId: string, id: string): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE payment_reminders SET status = 'sent', sent_at = now(), failure_code = NULL WHERE company_id = $1 AND id = $2 AND status = 'queued'`,
    [companyId, id],
  );
  return (rowCount ?? 0) > 0;
}

export async function markFailed(client: PoolClient, companyId: string, id: string, failureCode: string): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE payment_reminders SET status = 'failed', failure_code = $3 WHERE company_id = $1 AND id = $2 AND status = 'queued'`,
    [companyId, id, failureCode],
  );
  return (rowCount ?? 0) > 0;
}

// ---------------------------------------------------------------- templates (Q-RPT-02 A)

export interface TemplateRow {
  locale: 'en' | 'hi';
  subject: string;
  body: string;
  updatedAt: Date;
}

export async function findTemplate(client: PoolClient, companyId: string, locale: string): Promise<TemplateRow | null> {
  const { rows } = await client.query<{ locale: 'en' | 'hi'; subject: string; body: string; updated_at: Date }>(
    `SELECT locale, subject, body, updated_at FROM payment_reminder_templates WHERE company_id = $1 AND locale = $2`,
    [companyId, locale],
  );
  const r = rows[0];
  return r ? { locale: r.locale, subject: r.subject, body: r.body, updatedAt: r.updated_at } : null;
}

export async function upsertTemplate(
  client: PoolClient,
  companyId: string,
  userId: string,
  input: { locale: string; subject: string; body: string },
): Promise<TemplateRow> {
  const { rows } = await client.query<{ locale: 'en' | 'hi'; subject: string; body: string; updated_at: Date }>(
    `INSERT INTO payment_reminder_templates (company_id, locale, subject, body, updated_by) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (company_id, locale) DO UPDATE SET subject = EXCLUDED.subject, body = EXCLUDED.body, updated_by = EXCLUDED.updated_by, updated_at = now()
     RETURNING locale, subject, body, updated_at`,
    [companyId, input.locale, input.subject, input.body, userId],
  );
  const r = rows[0]!;
  return { locale: r.locale, subject: r.subject, body: r.body, updatedAt: r.updated_at };
}

/** Back to the built-in default: the company's own text is removed (a template is configuration, not correspondence). */
export async function deleteTemplate(client: PoolClient, companyId: string, locale: string): Promise<boolean> {
  const { rowCount } = await client.query(`DELETE FROM payment_reminder_templates WHERE company_id = $1 AND locale = $2`, [companyId, locale]);
  return (rowCount ?? 0) > 0;
}
