import type { PoolClient } from 'pg';

export interface PartyRow {
  id: string;
  status: 'active' | 'inactive';
  isSystem: boolean;
  createdAt: string;
  updatedAt: string;
  name: string;
  partyType: 'customer' | 'supplier' | 'both';
  legalName: string | null;
  gstin: string | null;
  pan: string | null;
  stateCode: string;
  phone: string | null;
  email: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  pincode: string | null;
  /**
   * Sourced from the party's control ledger (`ledgers.opening_balance` /
   * `opening_dr_cr` via `ledger_id`), not from a column on `parties` —
   * `parties` has no such columns (2026-08-27 architect decision, T-0301
   * addendum: the control ledger is the single source of truth). Defaults
   * to `0`/`dr` when `ledgerId` is null (should not happen in practice).
   */
  openingBalance: string;
  openingDrCr: 'dr' | 'cr';
  creditDays: number | null;
  /** T-1301 D10: decimal string, or null when no limit is set. */
  creditLimit: string | null;
  ledgerId: string | null;
  alias: string | null;
  uin: string | null;
  cin: string | null;
  udyamNumber: string | null;
  bankName: string | null;
  bankAccountNumber: string | null;
  bankIfsc: string | null;
}

interface PartyDbRow {
  id: string;
  status: 'active' | 'inactive';
  is_system: boolean;
  created_at: string;
  updated_at: string;
  name: string;
  party_type: 'customer' | 'supplier' | 'both';
  legal_name: string | null;
  gstin: string | null;
  pan: string | null;
  state_code: string;
  phone: string | null;
  email: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  pincode: string | null;
  opening_balance: string;
  opening_dr_cr: 'dr' | 'cr';
  credit_days: number | null;
  credit_limit: string | null;
  ledger_id: string | null;
  alias: string | null;
  uin: string | null;
  cin: string | null;
  udyam_number: string | null;
  bank_name: string | null;
  bank_account_number: string | null;
  bank_ifsc: string | null;
}

function mapRow(row: PartyDbRow): PartyRow {
  return {
    id: row.id,
    status: row.status,
    isSystem: row.is_system,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    name: row.name,
    partyType: row.party_type,
    legalName: row.legal_name,
    gstin: row.gstin,
    pan: row.pan,
    stateCode: row.state_code,
    phone: row.phone,
    email: row.email,
    addressLine1: row.address_line1,
    addressLine2: row.address_line2,
    city: row.city,
    pincode: row.pincode,
    openingBalance: row.opening_balance,
    openingDrCr: row.opening_dr_cr,
    creditDays: row.credit_days,
    creditLimit: row.credit_limit,
    ledgerId: row.ledger_id,
    alias: row.alias,
    uin: row.uin,
    cin: row.cin,
    udyamNumber: row.udyam_number,
    bankName: row.bank_name,
    bankAccountNumber: row.bank_account_number,
    bankIfsc: row.bank_ifsc,
  };
}

// `p.*` plus the control ledger's opening balance/dr-cr, defaulted when
// `ledger_id` is null. Every column reference in WHERE/ORDER BY must be
// qualified — both `parties` and `ledgers` have `status`, `name` and
// `created_at` columns, so an unqualified reference is ambiguous once the
// join is present.
const COLUMNS = `p.id, p.status, p.is_system, p.created_at, p.updated_at, p.name, p.party_type, p.legal_name, p.gstin, p.pan,
  p.state_code, p.phone, p.email, p.address_line1, p.address_line2, p.city, p.pincode,
  COALESCE(l.opening_balance, 0) AS opening_balance, COALESCE(l.opening_dr_cr, 'dr') AS opening_dr_cr,
  p.credit_days, p.credit_limit, p.ledger_id, p.alias, p.uin, p.cin, p.udyam_number, p.bank_name, p.bank_account_number, p.bank_ifsc`;

const FROM = `parties p LEFT JOIN ledgers l ON l.id = p.ledger_id`;

export interface ListPartiesFilter {
  companyId: string;
  status: 'active' | 'inactive' | 'all';
  search?: string;
  /** A `supplier`/`customer` filter also matches `both` (T-0301 — a "both" party must never be silently missing from either picker). */
  type?: 'customer' | 'supplier' | 'both';
  page: number;
  pageSize: number;
  sortColumn: 'name' | 'created_at';
  sortDir: 'asc' | 'desc';
}

export async function listParties(client: PoolClient, filter: ListPartiesFilter): Promise<{ rows: PartyRow[]; total: number }> {
  const conditions = ['p.company_id = $1'];
  const params: unknown[] = [filter.companyId];
  const add = (sql: string, value: unknown): void => {
    params.push(value);
    conditions.push(sql.replace('?', `$${params.length}`));
  };
  if (filter.status !== 'all') add('p.status = ?', filter.status);
  if (filter.search) {
    params.push(`%${filter.search}%`);
    const p = params.length;
    conditions.push(`(p.name ILIKE $${p} OR p.alias ILIKE $${p} OR p.gstin ILIKE $${p} OR p.phone ILIKE $${p} OR p.email ILIKE $${p})`);
  }
  if (filter.type) {
    if (filter.type === 'both') add('p.party_type = ?', 'both');
    else {
      params.push(filter.type, 'both');
      conditions.push(`p.party_type IN ($${params.length - 1}, $${params.length})`);
    }
  }
  const where = `WHERE ${conditions.join(' AND ')}`;

  // No join needed for the count — every condition above is on `parties`
  // columns only, and the join can never drop or duplicate a party row
  // (`ledger_id` is unique when set).
  const totalResult = await client.query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM parties p ${where}`, params);
  const rowsResult = await client.query<PartyDbRow>(
    `SELECT ${COLUMNS} FROM ${FROM} ${where}
     ORDER BY p.${filter.sortColumn} ${filter.sortDir}, p.id ASC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, filter.pageSize, (filter.page - 1) * filter.pageSize],
  );
  return { rows: rowsResult.rows.map(mapRow), total: Number(totalResult.rows[0]?.count ?? '0') };
}

export async function findPartyById(client: PoolClient, companyId: string, id: string): Promise<PartyRow | null> {
  const { rows } = await client.query<PartyDbRow>(`SELECT ${COLUMNS} FROM ${FROM} WHERE p.id = $1 AND p.company_id = $2`, [
    id,
    companyId,
  ]);
  return rows[0] ? mapRow(rows[0]) : null;
}

export interface InsertPartyInput {
  companyId: string;
  name: string;
  partyType: string;
  legalName: string | null;
  gstin: string | null;
  pan: string | null;
  stateCode: string;
  phone: string | null;
  email: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  pincode: string | null;
  creditDays: number | null;
  creditLimit: string | null;
  ledgerId: string;
  alias: string | null;
  uin: string | null;
  cin: string | null;
  udyamNumber: string | null;
  bankName: string | null;
  bankAccountNumber: string | null;
  bankIfsc: string | null;
}

export async function insertParty(client: PoolClient, input: InsertPartyInput): Promise<PartyRow> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO parties (company_id, name, party_type, legal_name, gstin, pan, state_code, phone, email,
       address_line1, address_line2, city, pincode, credit_days, credit_limit, ledger_id,
       alias, uin, cin, udyam_number, bank_name, bank_account_number, bank_ifsc)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23)
     RETURNING id`,
    [
      input.companyId,
      input.name,
      input.partyType,
      input.legalName,
      input.gstin,
      input.pan,
      input.stateCode,
      input.phone,
      input.email,
      input.addressLine1,
      input.addressLine2,
      input.city,
      input.pincode,
      input.creditDays,
      input.creditLimit,
      input.ledgerId,
      input.alias,
      input.uin,
      input.cin,
      input.udyamNumber,
      input.bankName,
      input.bankAccountNumber,
      input.bankIfsc,
    ],
  );
  const row = rows[0];
  if (!row) throw new Error('insertParty: INSERT ... RETURNING produced no row.');
  // The insert has no ledger join to draw `openingBalance`/`openingDrCr`
  // from — re-read through the joined view so the returned PartyRow is
  // built the same way every other read of a party is.
  const full = await findPartyById(client, input.companyId, row.id);
  if (!full) throw new Error('insertParty: row vanished immediately after insert.');
  return full;
}

export interface UpdatePartyInput {
  name?: string;
  partyType?: string;
  legalName?: string | null;
  gstin?: string | null;
  pan?: string | null;
  stateCode?: string;
  phone?: string | null;
  email?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  pincode?: string | null;
  creditDays?: number | null;
  creditLimit?: string | null;
  alias?: string | null;
  uin?: string | null;
  cin?: string | null;
  udyamNumber?: string | null;
  bankName?: string | null;
  bankAccountNumber?: string | null;
  bankIfsc?: string | null;
}

export async function updateParty(client: PoolClient, companyId: string, id: string, patch: UpdatePartyInput): Promise<PartyRow | null> {
  const sets: string[] = [];
  const values: unknown[] = [];
  let i = 1;
  const assign = (column: string, value: unknown): void => {
    sets.push(`${column} = $${i}`);
    values.push(value);
    i += 1;
  };
  if (patch.name !== undefined) assign('name', patch.name);
  if (patch.partyType !== undefined) assign('party_type', patch.partyType);
  if (patch.legalName !== undefined) assign('legal_name', patch.legalName);
  if (patch.gstin !== undefined) assign('gstin', patch.gstin);
  if (patch.pan !== undefined) assign('pan', patch.pan);
  if (patch.stateCode !== undefined) assign('state_code', patch.stateCode);
  if (patch.phone !== undefined) assign('phone', patch.phone);
  if (patch.email !== undefined) assign('email', patch.email);
  if (patch.addressLine1 !== undefined) assign('address_line1', patch.addressLine1);
  if (patch.addressLine2 !== undefined) assign('address_line2', patch.addressLine2);
  if (patch.city !== undefined) assign('city', patch.city);
  if (patch.pincode !== undefined) assign('pincode', patch.pincode);
  if (patch.creditDays !== undefined) assign('credit_days', patch.creditDays);
  if (patch.creditLimit !== undefined) assign('credit_limit', patch.creditLimit);
  if (patch.alias !== undefined) assign('alias', patch.alias);
  if (patch.uin !== undefined) assign('uin', patch.uin);
  if (patch.cin !== undefined) assign('cin', patch.cin);
  if (patch.udyamNumber !== undefined) assign('udyam_number', patch.udyamNumber);
  if (patch.bankName !== undefined) assign('bank_name', patch.bankName);
  if (patch.bankAccountNumber !== undefined) assign('bank_account_number', patch.bankAccountNumber);
  if (patch.bankIfsc !== undefined) assign('bank_ifsc', patch.bankIfsc);
  if (sets.length === 0) return findPartyById(client, companyId, id);
  sets.push('updated_at = now()');
  values.push(id, companyId);
  const { rows } = await client.query<{ id: string }>(
    `UPDATE parties SET ${sets.join(', ')} WHERE id = $${i} AND company_id = $${i + 1} RETURNING id`,
    values,
  );
  const row = rows[0];
  if (!row) return null;
  return findPartyById(client, companyId, row.id);
}

export async function updatePartyStatus(client: PoolClient, companyId: string, id: string, status: 'active' | 'inactive'): Promise<PartyRow | null> {
  const { rows } = await client.query<{ id: string }>(
    `UPDATE parties SET status = $1, updated_at = now() WHERE id = $2 AND company_id = $3 RETURNING id`,
    [status, id, companyId],
  );
  const row = rows[0];
  if (!row) return null;
  return findPartyById(client, companyId, row.id);
}

export interface PartyNameRow {
  id: string;
  name: string;
  legalName: string | null;
}

/**
 * Active parties' names only, for the Statement Engine's exact-match
 * auto-link (T-0402). Read-only; deliberately no other columns.
 */
export async function listActivePartyNames(client: PoolClient, companyId: string): Promise<PartyNameRow[]> {
  const { rows } = await client.query<{ id: string; name: string; legal_name: string | null }>(
    `SELECT id, name, legal_name FROM parties WHERE company_id = $1 AND status = 'active' ORDER BY id`,
    [companyId],
  );
  return rows.map((row) => ({ id: row.id, name: row.name, legalName: row.legal_name }));
}

export interface SupplierMatchRow {
  id: string;
  name: string;
  legalName: string | null;
  gstin: string | null;
}

/** T-1505: active supplier and both-type parties with the fields receipt vendor matching needs. Read-only. */
export async function listActiveSuppliersForMatching(client: PoolClient, companyId: string): Promise<SupplierMatchRow[]> {
  const { rows } = await client.query<{ id: string; name: string; legal_name: string | null; gstin: string | null }>(
    `SELECT id, name, legal_name, gstin FROM parties
      WHERE company_id = $1 AND status = 'active' AND party_type IN ('supplier','both') ORDER BY id`,
    [companyId],
  );
  return rows.map((row) => ({ id: row.id, name: row.name, legalName: row.legal_name, gstin: row.gstin }));
}

/** What statement posting needs about a party: its control ledger and whether both are usable (T-0803). */
export interface PartyPostingTargetRow {
  id: string;
  status: 'active' | 'inactive';
  ledgerId: string | null;
  /** The ledger and its group are both active. */
  ledgerActive: boolean;
}

export async function findPostingTargets(client: PoolClient, companyId: string, ids: string[]): Promise<PartyPostingTargetRow[]> {
  if (ids.length === 0) return [];
  const { rows } = await client.query<{ id: string; status: 'active' | 'inactive'; ledger_id: string | null; ledger_active: boolean }>(
    `SELECT p.id, p.status, p.ledger_id,
            COALESCE(l.status = 'active' AND g.status = 'active', false) AS ledger_active
       FROM parties p
       LEFT JOIN ledgers l ON l.id = p.ledger_id AND l.company_id = p.company_id
       LEFT JOIN ledger_groups g ON g.id = l.group_id AND g.company_id = l.company_id
      WHERE p.company_id = $1 AND p.id = ANY($2::uuid[])`,
    [companyId, ids],
  );
  return rows.map((r) => ({ id: r.id, status: r.status, ledgerId: r.ledger_id, ledgerActive: r.ledger_active }));
}

/** The inverse of `findPostingTargets`: the party that owns each control ledger (T-4202 D6). */
export interface PartyByLedgerRow {
  partyId: string;
  ledgerId: string;
  name: string;
  type: string;
}

/** T-4203: every party that has a control ledger (optionally just one party), for the settle-on-account list. */
export async function listWithLedgers(client: PoolClient, companyId: string, partyId?: string): Promise<PartyByLedgerRow[]> {
  const { rows } = await client.query<{ id: string; ledger_id: string; name: string; type: string }>(
    `SELECT id, ledger_id, name, party_type::text AS type FROM parties
      WHERE company_id = $1 AND ledger_id IS NOT NULL AND ($2::uuid IS NULL OR id = $2::uuid)`,
    [companyId, partyId ?? null],
  );
  return rows.map((r) => ({ partyId: r.id, ledgerId: r.ledger_id, name: r.name, type: r.type }));
}

export async function findByLedgerIds(client: PoolClient, companyId: string, ledgerIds: string[]): Promise<PartyByLedgerRow[]> {
  if (ledgerIds.length === 0) return [];
  const { rows } = await client.query<{ id: string; ledger_id: string; name: string; type: string }>(
    `SELECT id, ledger_id, name, party_type::text AS type FROM parties WHERE company_id = $1 AND ledger_id = ANY($2::uuid[])`,
    [companyId, ledgerIds],
  );
  return rows.map((r) => ({ partyId: r.id, ledgerId: r.ledger_id, name: r.name, type: r.type }));
}

/** T-4901: what tax deduction needs to know about a party. The PAN falls back to the ten characters a GSTIN carries. */
export interface PartyTaxIdentityRow {
  partyId: string;
  name: string;
  pan: string | null;
  ledgerId: string | null;
  active: boolean;
}

export async function listTaxIdentities(client: PoolClient, companyId: string, partyIds: string[]): Promise<PartyTaxIdentityRow[]> {
  if (partyIds.length === 0) return [];
  const { rows } = await client.query<{ id: string; name: string; pan: string | null; ledger_id: string | null; active: boolean }>(
    `SELECT id, name, upper(COALESCE(NULLIF(pan, ''), substr(NULLIF(gstin, ''), 3, 10))) AS pan, ledger_id, status = 'active' AS active
       FROM parties WHERE company_id = $1 AND id = ANY($2::uuid[])`,
    [companyId, partyIds],
  );
  return rows.map((r) => ({ partyId: r.id, name: r.name, pan: r.pan, ledgerId: r.ledger_id, active: r.active }));
}

/** T-1710: the slim party record the outstanding reports need. */
export interface ReportPartyRow {
  id: string;
  name: string;
  gstin: string | null;
  pan: string | null;
  partyType: 'customer' | 'supplier' | 'both';
  creditDays: number | null;
  email: string | null;
  phone: string | null;
  ledgerId: string | null;
  stateCode: string;
  status: 'active' | 'inactive';
}

export async function listForReports(client: PoolClient, companyId: string, filter: { ids?: string[] | undefined; types?: Array<'customer' | 'supplier' | 'both'> | undefined }): Promise<ReportPartyRow[]> {
  const { rows } = await client.query<{ id: string; name: string; gstin: string | null; pan: string | null; party_type: ReportPartyRow['partyType']; credit_days: number | null; email: string | null; phone: string | null; ledger_id: string | null; state_code: string; status: 'active' | 'inactive' }>(
    `SELECT id, name, gstin, pan, party_type::text AS party_type, credit_days, email, phone, ledger_id, state_code, status::text AS status FROM parties
      WHERE company_id = $1 AND ($2::uuid[] IS NULL OR id = ANY($2::uuid[])) AND ($3::text[] IS NULL OR party_type::text = ANY($3::text[]))
      ORDER BY name, id`,
    [companyId, filter.ids ?? null, filter.types ?? null],
  );
  return rows.map((r) => ({ id: r.id, name: r.name, gstin: r.gstin, pan: r.pan, partyType: r.party_type, creditDays: r.credit_days, email: r.email, phone: r.phone, ledgerId: r.ledger_id, stateCode: r.state_code, status: r.status }));
}

/** T-7102: where parties are, for papers that go to the government. */
export interface PartyAddressRow {
  id: string;
  legalName: string | null;
  city: string | null;
  pincode: string | null;
}
export async function listAddresses(client: PoolClient, companyId: string, partyIds: string[]): Promise<PartyAddressRow[]> {
  if (partyIds.length === 0) return [];
  const { rows } = await client.query<PartyAddressRow>(`SELECT id, legal_name AS "legalName", city, pincode FROM parties WHERE company_id = $1 AND id = ANY($2::uuid[])`, [companyId, partyIds]);
  return rows;
}
