import type { PoolClient } from 'pg';

import { COMPANY_COLUMNS, mapCompanyRow, type CompanyEntityTypeValue, type CompanyRow } from './tenancy.repository.js';

/**
 * T-0704 — profile reads and writes. Plain parameterised SQL on the request's
 * RLS-scoped client, like tenancy.repository.ts. No business logic here.
 */

/** The full profile column set a `PUT` replaces (omitted optionals arrive as null). */
export interface ProfileWrite {
  name: string;
  legalName: string | null;
  gstin: string | null;
  pan: string | null;
  addressLine1: string;
  addressLine2: string | null;
  city: string | null;
  stateCode: string;
  pincode: string;
  phone: string;
  email: string;
  financialYearStartMonth: number;
  entityType: CompanyEntityTypeValue | null;
}

export async function replaceProfile(client: PoolClient, companyId: string, p: ProfileWrite): Promise<CompanyRow | null> {
  const { rows } = await client.query(
    `UPDATE companies
        SET name = $2, legal_name = $3, gstin = $4, pan = $5, address_line1 = $6, address_line2 = $7,
            city = $8, state_code = $9, pincode = $10, phone = $11, email = $12,
            financial_year_start_month = $13, entity_type = $14, updated_at = now()
      WHERE id = $1
      RETURNING ${COMPANY_COLUMNS}`,
    [
      companyId,
      p.name,
      p.legalName,
      p.gstin,
      p.pan,
      p.addressLine1,
      p.addressLine2,
      p.city,
      p.stateCode,
      p.pincode,
      p.phone,
      p.email,
      p.financialYearStartMonth,
      p.entityType,
    ],
  );
  return rows[0] ? mapCompanyRow(rows[0]) : null;
}

export async function setLogo(
  client: PoolClient,
  companyId: string,
  logo: { key: string; contentType: string; sha256: string },
): Promise<CompanyRow | null> {
  const { rows } = await client.query(
    `UPDATE companies
        SET logo_file_key = $2, logo_content_type = $3, logo_sha256 = $4, logo_updated_at = now(), updated_at = now()
      WHERE id = $1
      RETURNING ${COMPANY_COLUMNS}`,
    [companyId, logo.key, logo.contentType, logo.sha256],
  );
  return rows[0] ? mapCompanyRow(rows[0]) : null;
}

/** Clears the logo columns; the stored file is kept on purpose (T-0704 D7). */
export async function clearLogo(client: PoolClient, companyId: string): Promise<CompanyRow | null> {
  const { rows } = await client.query(
    `UPDATE companies
        SET logo_file_key = NULL, logo_content_type = NULL, logo_sha256 = NULL, logo_updated_at = NULL, updated_at = now()
      WHERE id = $1
      RETURNING ${COMPANY_COLUMNS}`,
    [companyId],
  );
  return rows[0] ? mapCompanyRow(rows[0]) : null;
}

export async function findLogo(
  client: PoolClient,
  companyId: string,
): Promise<{ key: string; contentType: string; sha256: string } | null> {
  const { rows } = await client.query<{ logo_file_key: string | null; logo_content_type: string | null; logo_sha256: string | null }>(
    'SELECT logo_file_key, logo_content_type, logo_sha256 FROM companies WHERE id = $1',
    [companyId],
  );
  const row = rows[0];
  if (!row?.logo_file_key || !row.logo_content_type || !row.logo_sha256) return null;
  return { key: row.logo_file_key, contentType: row.logo_content_type, sha256: row.logo_sha256 };
}
