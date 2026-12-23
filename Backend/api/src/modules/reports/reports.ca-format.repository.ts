import type { CaFormatHead, CaFormatTextKey } from '@books/shared';
import type { PoolClient } from 'pg';

/** T-5801 - the lines a person chose for ledgers, and the written notes. */
export async function listHeads(client: PoolClient, companyId: string): Promise<Map<string, CaFormatHead>> {
  const { rows } = await client.query<{ ledger_id: string; head: CaFormatHead }>('SELECT ledger_id, head FROM ca_format_heads WHERE company_id = $1', [companyId]);
  return new Map(rows.map((r) => [r.ledger_id, r.head]));
}

export async function setHead(client: PoolClient, i: { companyId: string; ledgerId: string; head: CaFormatHead | null; userId: string }): Promise<void> {
  if (i.head === null) {
    await client.query('DELETE FROM ca_format_heads WHERE company_id = $1 AND ledger_id = $2', [i.companyId, i.ledgerId]);
    return;
  }
  await client.query(
    `INSERT INTO ca_format_heads (company_id, ledger_id, head, updated_by) VALUES ($1, $2, $3, $4)
     ON CONFLICT (company_id, ledger_id) DO UPDATE SET head = EXCLUDED.head, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [i.companyId, i.ledgerId, i.head, i.userId],
  );
}

export interface NoteRow {
  key: CaFormatTextKey;
  yearStart: string;
  body: string;
  version: number;
}

/** For each note the text of the year, or of the latest year before it. */
export async function listNotes(client: PoolClient, companyId: string, yearStart: string): Promise<NoteRow[]> {
  const { rows } = await client.query<{ key: CaFormatTextKey; year_start: string; body: string; version: number }>(
    `SELECT DISTINCT ON (key) key, year_start::text, body, version FROM ca_format_notes
      WHERE company_id = $1 AND year_start <= $2::date ORDER BY key, year_start DESC`,
    [companyId, yearStart],
  );
  return rows.map((r) => ({ key: r.key, yearStart: r.year_start, body: r.body, version: r.version }));
}

/** The new version, or null when someone else saved this year's text in between. */
export async function saveNote(
  client: PoolClient,
  i: { companyId: string; yearStart: string; key: CaFormatTextKey; text: string; expectedVersion: number | null; userId: string },
): Promise<number | null> {
  const { rows } = await client.query<{ version: number }>(
    i.expectedVersion === null
      ? `INSERT INTO ca_format_notes (company_id, year_start, key, body, updated_by) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT DO NOTHING RETURNING version`
      : `UPDATE ca_format_notes SET body = $4, updated_by = $5, updated_at = now(), version = version + 1
          WHERE company_id = $1 AND year_start = $2 AND key = $3 AND version = $6 RETURNING version`,
    [i.companyId, i.yearStart, i.key, i.text, i.userId, ...(i.expectedVersion === null ? [] : [i.expectedVersion])],
  );
  return rows[0]?.version ?? null;
}
