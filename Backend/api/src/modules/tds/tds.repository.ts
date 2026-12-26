import type { TdsDocumentType, TdsKind, TdsSection } from '@books/shared';
import type { PoolClient } from 'pg';

/**
 * SQL for the tds module (T-4901). Every company statement carries an explicit `company_id` on top of forced RLS
 * (HANDOFF §9.8). Dates and numerics are read as text. No business logic.
 */

/** One writer at a time per company: sources, entries and deposits are checked against each other. Released at commit. */
export async function lockCompany(client: PoolClient, companyId: string): Promise<void> {
  await client.query(`SELECT pg_advisory_xact_lock(hashtextextended('tds:' || $1, 0))`, [companyId]);
}

// ---------------------------------------------------------------- sections and settings

/** The row of each code in force on `asOf`. */
export async function listSections(client: PoolClient, asOf: string): Promise<TdsSection[]> {
  const { rows } = await client.query<TdsSection>(
    `SELECT code, kind, name, "statuteRef", "oldSection", rate, "noPanFloor", "thresholdMode", "thresholdSingle", "thresholdAggregate", "payeeClass", "effectiveFrom"
       FROM (SELECT DISTINCT ON (code) code, kind, name, sort_order, statute_ref AS "statuteRef", old_section AS "oldSection", rate::text AS rate,
                    no_pan_floor::text AS "noPanFloor", threshold_mode AS "thresholdMode", threshold_single::text AS "thresholdSingle",
                    threshold_aggregate::text AS "thresholdAggregate", payee_class AS "payeeClass", effective_from::text AS "effectiveFrom"
               FROM tds_sections WHERE effective_from <= $1::date ORDER BY code, effective_from DESC) s
      ORDER BY kind DESC, sort_order, code`,
    [asOf],
  );
  return rows;
}

export interface SettingsRow {
  tan: string | null;
  responsibleName: string | null;
  responsibleDesignation: string | null;
  version: number;
}

export async function findSettings(client: PoolClient, companyId: string): Promise<SettingsRow | null> {
  const { rows } = await client.query<SettingsRow>(
    `SELECT tan, responsible_name AS "responsibleName", responsible_designation AS "responsibleDesignation", version FROM tds_settings WHERE company_id = $1`,
    [companyId],
  );
  return rows[0] ?? null;
}

export async function saveSettings(client: PoolClient, companyId: string, userId: string, v: Omit<SettingsRow, 'version'>): Promise<void> {
  await client.query(
    `INSERT INTO tds_settings (company_id, tan, responsible_name, responsible_designation, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $5)
     ON CONFLICT (company_id) DO UPDATE SET tan = $2, responsible_name = $3, responsible_designation = $4, updated_by = $5, updated_at = now(), version = tds_settings.version + 1`,
    [companyId, v.tan, v.responsibleName, v.responsibleDesignation, userId],
  );
}

// ---------------------------------------------------------------- party sections and exclusions

export async function listPartySections(client: PoolClient, companyId: string, kind: TdsKind): Promise<Map<string, string>> {
  const { rows } = await client.query<{ party_id: string; section_code: string }>(
    'SELECT party_id, section_code FROM tds_party_profiles WHERE company_id = $1 AND kind = $2',
    [companyId, kind],
  );
  return new Map(rows.map((r) => [r.party_id, r.section_code]));
}

export async function setPartySection(client: PoolClient, companyId: string, userId: string, partyId: string, kind: TdsKind, code: string | null): Promise<void> {
  if (code === null) {
    await client.query('DELETE FROM tds_party_profiles WHERE company_id = $1 AND party_id = $2 AND kind = $3', [companyId, partyId, kind]);
    return;
  }
  await client.query(
    `INSERT INTO tds_party_profiles (company_id, party_id, kind, section_code, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $5)
     ON CONFLICT (company_id, party_id, kind) DO UPDATE SET section_code = $4, updated_by = $5, updated_at = now()`,
    [companyId, partyId, kind, code, userId],
  );
}

export interface ExclusionRow {
  sourceType: TdsDocumentType;
  sourceId: string;
  reason: 'not_covered' | 'declaration' | 'exempt_party' | 'already_deducted' | 'other';
  note: string | null;
}

export async function listExclusions(client: PoolClient, companyId: string, kind: TdsKind): Promise<ExclusionRow[]> {
  const { rows } = await client.query<ExclusionRow>(
    `SELECT source_type AS "sourceType", source_id AS "sourceId", reason, note FROM tds_exclusions WHERE company_id = $1 AND kind = $2`,
    [companyId, kind],
  );
  return rows;
}

export async function insertExclusion(client: PoolClient, companyId: string, userId: string, kind: TdsKind, row: ExclusionRow): Promise<boolean> {
  const { rowCount } = await client.query(
    `INSERT INTO tds_exclusions (company_id, kind, source_type, source_id, reason, note, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING`,
    [companyId, kind, row.sourceType, row.sourceId, row.reason, row.note, userId],
  );
  return (rowCount ?? 0) > 0;
}

export async function deleteExclusion(client: PoolClient, companyId: string, kind: TdsKind, sourceType: TdsDocumentType, sourceId: string): Promise<boolean> {
  const { rowCount } = await client.query(
    'DELETE FROM tds_exclusions WHERE company_id = $1 AND kind = $2 AND source_type = $3 AND source_id = $4',
    [companyId, kind, sourceType, sourceId],
  );
  return (rowCount ?? 0) > 0;
}

// ---------------------------------------------------------------- entries

export interface EntryRow {
  id: string;
  kind: TdsKind;
  partyId: string;
  partyName: string;
  pan: string | null;
  sectionCode: string;
  sourceType: TdsDocumentType | 'manual';
  sourceId: string | null;
  sourceNumber: string | null;
  deductionDate: string;
  base: string;
  rate: string;
  rateReason: 'standard' | 'no_pan' | 'lower_certificate';
  certificateNumber: string | null;
  tax: string;
  note: string | null;
  voucherId: string;
  /** T-6707: charged on the invoice itself, whose voucher it shares. */
  onInvoice: boolean;
  /** Every deposit this entry was ever put in; at most one of them is live. */
  depositIds: string[];
}

const ENTRY_SELECT = `SELECT e.id, e.kind, e.party_id AS "partyId", e.party_name AS "partyName", e.party_pan AS pan, e.section_code AS "sectionCode",
        e.source_type AS "sourceType", e.source_id AS "sourceId", e.source_number AS "sourceNumber", e.deduction_date::text AS "deductionDate",
        e.base_amount::text AS base, e.rate::text AS rate, e.rate_reason AS "rateReason", e.certificate_number AS "certificateNumber",
        e.tax_amount::text AS tax, e.note, e.voucher_id AS "voucherId", COALESCE(e.client_ref = e.source_id, false) AS "onInvoice",
        ARRAY(SELECT d.deposit_id FROM tds_deposit_entries d WHERE d.company_id = e.company_id AND d.entry_id = e.id) AS "depositIds"
   FROM tds_entries e WHERE e.company_id = $1`;

export type EntryFilter =
  | { kind: TdsKind; from: string; to: string }
  | { ids: string[] }
  | { clientRef: string }
  | { voucherId: string }
  /** Every entry of the year, plus every entry on the given documents whatever its own date. */
  | { kind: TdsKind; from: string; to: string; sourceIds: string[] };

export async function listEntries(client: PoolClient, companyId: string, filter: EntryFilter): Promise<EntryRow[]> {
  let where: string;
  let values: unknown[];
  if ('ids' in filter) [where, values] = ['e.id = ANY($2::uuid[])', [filter.ids]];
  else if ('clientRef' in filter) [where, values] = ['e.client_ref = $2', [filter.clientRef]];
  else if ('voucherId' in filter) [where, values] = ['e.voucher_id = $2', [filter.voucherId]];
  else if ('sourceIds' in filter) {
    [where, values] = [
      'e.kind = $2 AND (e.deduction_date BETWEEN $3::date AND $4::date OR e.source_id = ANY($5::uuid[]))',
      [filter.kind, filter.from, filter.to, filter.sourceIds],
    ];
  } else [where, values] = ['e.kind = $2 AND e.deduction_date BETWEEN $3::date AND $4::date', [filter.kind, filter.from, filter.to]];
  const { rows } = await client.query<EntryRow>(`${ENTRY_SELECT} AND ${where} ORDER BY e.deduction_date, e.created_at, e.id`, [companyId, ...values]);
  return rows;
}

export async function insertEntry(
  client: PoolClient,
  companyId: string,
  userId: string,
  e: Omit<EntryRow, 'depositIds' | 'onInvoice'> & { clientRef: string },
): Promise<void> {
  await client.query(
    `INSERT INTO tds_entries (id, company_id, kind, party_id, party_name, party_pan, section_code, source_type, source_id, source_number,
                              deduction_date, base_amount, rate, rate_reason, certificate_number, tax_amount, note, voucher_id, client_ref, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)`,
    [
      e.id, companyId, e.kind, e.partyId, e.partyName, e.pan, e.sectionCode, e.sourceType, e.sourceId, e.sourceNumber,
      e.deductionDate, e.base, e.rate, e.rateReason, e.certificateNumber, e.tax, e.note, e.voucherId, e.clientRef, userId,
    ],
  );
}

// ---------------------------------------------------------------- deposits

export interface DepositRow {
  id: string;
  kind: TdsKind;
  depositDate: string;
  tax: string;
  interest: string;
  fee: string;
  bankLedgerId: string;
  bsrCode: string | null;
  challanSerial: string | null;
  voucherId: string;
  entryIds: string[];
}

const DEPOSIT_SELECT = `SELECT d.id, d.kind, d.deposit_date::text AS "depositDate", d.tax_total::text AS tax, d.interest::text AS interest, d.fee::text AS fee,
        d.bank_ledger_id AS "bankLedgerId", d.bsr_code AS "bsrCode", d.challan_serial AS "challanSerial", d.voucher_id AS "voucherId",
        ARRAY(SELECT x.entry_id FROM tds_deposit_entries x WHERE x.company_id = d.company_id AND x.deposit_id = d.id) AS "entryIds"
   FROM tds_deposits d WHERE d.company_id = $1`;

export async function listDeposits(client: PoolClient, companyId: string, filter: { ids: string[] } | { clientRef: string } | { voucherId: string }): Promise<DepositRow[]> {
  const [where, value] =
    'ids' in filter ? ['d.id = ANY($2::uuid[])', filter.ids] : 'clientRef' in filter ? ['d.client_ref = $2', filter.clientRef] : ['d.voucher_id = $2', filter.voucherId];
  const { rows } = await client.query<DepositRow>(`${DEPOSIT_SELECT} AND ${where} ORDER BY d.deposit_date DESC, d.created_at DESC, d.id`, [companyId, value]);
  return rows;
}

export async function insertDeposit(client: PoolClient, companyId: string, userId: string, d: DepositRow & { clientRef: string }): Promise<void> {
  await client.query(
    `INSERT INTO tds_deposits (id, company_id, kind, deposit_date, tax_total, interest, fee, bank_ledger_id, bsr_code, challan_serial, voucher_id, client_ref, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
    [d.id, companyId, d.kind, d.depositDate, d.tax, d.interest, d.fee, d.bankLedgerId, d.bsrCode, d.challanSerial, d.voucherId, d.clientRef, userId],
  );
  await client.query('INSERT INTO tds_deposit_entries (company_id, deposit_id, entry_id) SELECT $1, $2, unnest($3::uuid[])', [companyId, d.id, d.entryIds]);
}

export async function setChallan(client: PoolClient, companyId: string, userId: string, id: string, bsrCode: string, serial: string): Promise<void> {
  await client.query(
    'UPDATE tds_deposits SET bsr_code = $3, challan_serial = $4, updated_by = $5, updated_at = now() WHERE company_id = $1 AND id = $2',
    [companyId, id, bsrCode, serial, userId],
  );
}
