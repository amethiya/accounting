import type { PoolClient } from 'pg';

export interface SeriesRow {
  id: string;
  prefix: string;
  nextValue: string;
  startValue: string;
  padWidth: number;
}

export interface SeriesRowFull extends SeriesRow {
  financialYearId: string;
  seriesKey: string;
}

export interface TemplateRow {
  seriesKey: string;
  prefix: string;
  padWidth: number;
}

/** A financial year, read-only (T-0902 D7: the series rows reference it by FK; importing accounting would be a cycle). */
export interface FinancialYearRow {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  status: 'open' | 'closed';
}

/**
 * Creates the FY's series row if absent, from the company template when there is
 * one, else from the given defaults (T-0902 D1). One statement, so the template
 * read and the insert cannot disagree.
 */
export async function insertSeriesIfAbsent(
  client: PoolClient,
  companyId: string,
  financialYearId: string,
  seriesKey: string,
  defaults: { prefix: string; padWidth: number },
): Promise<void> {
  await client.query(
    `INSERT INTO number_series (company_id, financial_year_id, series_key, prefix, pad_width)
     SELECT $1, $2, $3, COALESCE(t.prefix, $4), COALESCE(t.pad_width, $5)
       FROM (SELECT 1) AS one
       LEFT JOIN company_series_templates t ON t.company_id = $1 AND t.series_key = $3
     ON CONFLICT (company_id, financial_year_id, series_key) DO NOTHING`,
    [companyId, financialYearId, seriesKey, defaults.prefix, defaults.padWidth],
  );
}

/** Row-locks the series until the caller's transaction ends: that lock is what makes numbering gapless. */
export async function lockSeries(client: PoolClient, companyId: string, financialYearId: string, seriesKey: string): Promise<SeriesRow> {
  const { rows } = await client.query<{ id: string; prefix: string; next_value: string; start_value: string; pad_width: number }>(
    `SELECT id, prefix, next_value::text AS next_value, start_value::text AS start_value, pad_width
       FROM number_series
      WHERE company_id = $1 AND financial_year_id = $2 AND series_key = $3
        FOR UPDATE`,
    [companyId, financialYearId, seriesKey],
  );
  const row = rows[0];
  if (!row) throw new Error('lockSeries: series row missing after insert-if-absent.');
  return { id: row.id, prefix: row.prefix, nextValue: row.next_value, startValue: row.start_value, padWidth: row.pad_width };
}

export async function advanceSeries(client: PoolClient, id: string): Promise<void> {
  await client.query(`UPDATE number_series SET next_value = next_value + 1, updated_at = now() WHERE id = $1`, [id]);
}

/** Moves the counter past a number that was issued outside the app. Only called on a row the caller holds `FOR UPDATE`. */
export async function advanceSeriesPast(client: PoolClient, id: string, seq: number): Promise<void> {
  await client.query(`UPDATE number_series SET next_value = $2::bigint + 1, updated_at = now() WHERE id = $1 AND next_value <= $2::bigint`, [id, seq]);
}

/** The edit: only called on a row the caller holds `FOR UPDATE` with nothing issued. `next_value` follows `start_value`. */
export async function updateUnissuedSeries(
  client: PoolClient,
  id: string,
  v: { prefix: string; padWidth: number; startValue: string },
  userId: string,
): Promise<void> {
  await client.query(
    `UPDATE number_series
        SET prefix = $2, pad_width = $3, start_value = $4::bigint, next_value = $4::bigint, updated_by = $5, updated_at = now()
      WHERE id = $1`,
    [id, v.prefix, v.padWidth, v.startValue, userId],
  );
}

export async function listTemplates(client: PoolClient, companyId: string): Promise<TemplateRow[]> {
  const { rows } = await client.query<{ series_key: string; prefix: string; pad_width: number }>(
    `SELECT series_key, prefix, pad_width FROM company_series_templates WHERE company_id = $1`,
    [companyId],
  );
  return rows.map((r) => ({ seriesKey: r.series_key, prefix: r.prefix, padWidth: r.pad_width }));
}

export async function upsertTemplate(client: PoolClient, companyId: string, t: TemplateRow, userId: string): Promise<void> {
  await client.query(
    `INSERT INTO company_series_templates (company_id, series_key, prefix, pad_width, updated_by)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (company_id, series_key)
     DO UPDATE SET prefix = EXCLUDED.prefix, pad_width = EXCLUDED.pad_width, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [companyId, t.seriesKey, t.prefix, t.padWidth, userId],
  );
}

export async function listFinancialYears(client: PoolClient, companyId: string): Promise<FinancialYearRow[]> {
  const { rows } = await client.query<{ id: string; label: string; start_date: string; end_date: string; status: 'open' | 'closed' }>(
    `SELECT id, label, start_date::text AS start_date, end_date::text AS end_date, status
       FROM financial_years WHERE company_id = $1 ORDER BY start_date DESC`,
    [companyId],
  );
  return rows.map((r) => ({ id: r.id, label: r.label, startDate: r.start_date, endDate: r.end_date, status: r.status }));
}

export async function findFinancialYear(client: PoolClient, companyId: string, id: string): Promise<FinancialYearRow | null> {
  const { rows } = await client.query<{ id: string; label: string; start_date: string; end_date: string; status: 'open' | 'closed' }>(
    `SELECT id, label, start_date::text AS start_date, end_date::text AS end_date, status
       FROM financial_years WHERE company_id = $1 AND id = $2`,
    [companyId, id],
  );
  const r = rows[0];
  return r ? { id: r.id, label: r.label, startDate: r.start_date, endDate: r.end_date, status: r.status } : null;
}

export async function listSeriesRows(client: PoolClient, companyId: string, financialYearId?: string): Promise<SeriesRowFull[]> {
  const { rows } = await client.query<{
    id: string; financial_year_id: string; series_key: string; prefix: string; next_value: string; start_value: string; pad_width: number;
  }>(
    `SELECT id, financial_year_id, series_key, prefix, next_value::text AS next_value, start_value::text AS start_value, pad_width
       FROM number_series
      WHERE company_id = $1 AND ($2::uuid IS NULL OR financial_year_id = $2)`,
    [companyId, financialYearId ?? null],
  );
  return rows.map((r) => ({
    id: r.id,
    financialYearId: r.financial_year_id,
    seriesKey: r.series_key,
    prefix: r.prefix,
    nextValue: r.next_value,
    startValue: r.start_value,
    padWidth: r.pad_width,
  }));
}

/**
 * Template-level clash with rows that already exist: another series' FY row with
 * this prefix in a FY where `seriesKey` has no row yet (it would be created from
 * this template and collide).
 */
export async function templatePrefixClashesWithRows(client: PoolClient, companyId: string, seriesKey: string, prefix: string): Promise<boolean> {
  const { rows } = await client.query(
    `SELECT 1 FROM number_series o
      WHERE o.company_id = $1 AND o.series_key <> $2 AND lower(o.prefix) = lower($3)
        AND NOT EXISTS (SELECT 1 FROM number_series s
                         WHERE s.company_id = o.company_id AND s.financial_year_id = o.financial_year_id AND s.series_key = $2)
      LIMIT 1`,
    [companyId, seriesKey, prefix],
  );
  return rows.length > 0;
}
