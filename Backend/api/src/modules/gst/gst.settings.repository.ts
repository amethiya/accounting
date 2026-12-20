import type { PoolClient } from 'pg';

import type { SettingsRow } from './gst.types.js';

/**
 * SQL for the company-scoped GST tables (T-1901). Every statement carries an explicit `company_id` (HANDOFF §9.8)
 * on top of forced RLS. No business logic.
 */

interface SettingsDbRow {
  return_frequency: SettingsRow['returnFrequency'];
  itc_basis: SettingsRow['itcBasis'];
  aato_band: SettingsRow['aatoBand'];
  version: number;
  updated_at: Date;
  updated_by: string | null;
  updated_by_name: string | null;
}

export async function insertSettingsIfAbsent(client: PoolClient, companyId: string): Promise<void> {
  await client.query('INSERT INTO gst_company_settings (company_id) VALUES ($1) ON CONFLICT (company_id) DO NOTHING', [companyId]);
}

export async function findSettings(client: PoolClient, companyId: string, forUpdate = false): Promise<SettingsRow | null> {
  const { rows } = await client.query<SettingsDbRow>(
    `SELECT s.return_frequency, s.itc_basis, s.aato_band, s.version, s.updated_at, s.updated_by, u.full_name AS updated_by_name
       FROM gst_company_settings s LEFT JOIN users u ON u.id = s.updated_by
      WHERE s.company_id = $1${forUpdate ? ' FOR UPDATE OF s' : ''}`,
    [companyId],
  );
  const r = rows[0];
  if (!r) return null;
  return {
    returnFrequency: r.return_frequency,
    itcBasis: r.itc_basis,
    aatoBand: r.aato_band,
    version: r.version,
    updatedAt: r.updated_at.toISOString(),
    updatedBy: r.updated_by && r.updated_by_name ? { id: r.updated_by, name: r.updated_by_name } : null,
  };
}

export async function updateSettings(
  client: PoolClient,
  companyId: string,
  userId: string,
  v: { returnFrequency: string; itcBasis: string; aatoBand: string },
): Promise<void> {
  await client.query(
    `UPDATE gst_company_settings
        SET return_frequency = $3, itc_basis = $4, aato_band = $5, version = version + 1, updated_at = now(), updated_by = $2
      WHERE company_id = $1`,
    [companyId, userId, v.returnFrequency, v.itcBasis, v.aatoBand],
  );
}

// ------------------------------------------------------------ rate classifications

export async function listClassifications(client: PoolClient, companyId: string): Promise<{ taxRateId: string; category: string }[]> {
  const { rows } = await client.query<{ tax_rate_id: string; category: string }>(
    'SELECT tax_rate_id, category FROM gst_rate_classifications WHERE company_id = $1',
    [companyId],
  );
  return rows.map((r) => ({ taxRateId: r.tax_rate_id, category: r.category }));
}

export async function upsertClassification(client: PoolClient, companyId: string, taxRateId: string, category: string, userId: string): Promise<void> {
  await client.query(
    `INSERT INTO gst_rate_classifications (company_id, tax_rate_id, category, updated_by) VALUES ($1, $2, $3, $4)
     ON CONFLICT (company_id, tax_rate_id) DO UPDATE SET category = EXCLUDED.category, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [companyId, taxRateId, category, userId],
  );
}

export async function deleteClassification(client: PoolClient, companyId: string, taxRateId: string): Promise<void> {
  await client.query('DELETE FROM gst_rate_classifications WHERE company_id = $1 AND tax_rate_id = $2', [companyId, taxRateId]);
}

// ------------------------------------------------------------------ unit mappings

export async function listUnitMappings(client: PoolClient, companyId: string): Promise<{ unit: string; uqc: string }[]> {
  const { rows } = await client.query<{ unit: string; uqc: string }>('SELECT unit, uqc FROM gst_unit_mappings WHERE company_id = $1', [companyId]);
  return rows;
}

export async function upsertUnitMapping(client: PoolClient, companyId: string, unit: string, uqc: string, userId: string): Promise<void> {
  await client.query(
    `INSERT INTO gst_unit_mappings (company_id, unit, uqc, updated_by) VALUES ($1, $2, $3, $4)
     ON CONFLICT (company_id, unit) DO UPDATE SET uqc = EXCLUDED.uqc, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [companyId, unit, uqc, userId],
  );
}

export async function deleteUnitMapping(client: PoolClient, companyId: string, unit: string): Promise<void> {
  await client.query('DELETE FROM gst_unit_mappings WHERE company_id = $1 AND unit = $2', [companyId, unit]);
}
