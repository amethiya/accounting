import type { PoolClient } from 'pg';

export interface BankAccountRow {
  id: string;
  status: 'active' | 'inactive';
  isSystem: boolean;
  createdAt: string;
  updatedAt: string;
  name: string;
  bankName: string | null;
  accountNumber: string;
  ifsc: string;
  branch: string | null;
  ledgerId: string | null;
}

interface BankAccountDbRow {
  id: string;
  status: 'active' | 'inactive';
  is_system: boolean;
  created_at: string;
  updated_at: string;
  name: string;
  bank_name: string | null;
  account_number: string;
  ifsc: string;
  branch: string | null;
  ledger_id: string | null;
}

function mapRow(row: BankAccountDbRow): BankAccountRow {
  return {
    id: row.id,
    status: row.status,
    isSystem: row.is_system,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    name: row.name,
    bankName: row.bank_name,
    accountNumber: row.account_number,
    ifsc: row.ifsc,
    branch: row.branch,
    ledgerId: row.ledger_id,
  };
}

const COLUMNS = `id, status, is_system, created_at, updated_at, name, bank_name, account_number, ifsc, branch, ledger_id`;

export interface ListBankAccountsFilter {
  companyId: string;
  status: 'active' | 'inactive' | 'all';
  search?: string;
  page: number;
  pageSize: number;
  sortColumn: 'name' | 'created_at';
  sortDir: 'asc' | 'desc';
}

export async function listBankAccounts(client: PoolClient, filter: ListBankAccountsFilter): Promise<{ rows: BankAccountRow[]; total: number }> {
  const conditions = ['company_id = $1'];
  const params: unknown[] = [filter.companyId];
  const add = (sql: string, value: unknown): void => {
    params.push(value);
    conditions.push(sql.replace('?', `$${params.length}`));
  };
  if (filter.status !== 'all') add('status = ?', filter.status);
  if (filter.search) {
    params.push(`%${filter.search}%`);
    const p = params.length;
    conditions.push(`(name ILIKE $${p} OR bank_name ILIKE $${p} OR account_number ILIKE $${p})`);
  }
  const where = `WHERE ${conditions.join(' AND ')}`;

  const totalResult = await client.query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM bank_accounts ${where}`, params);
  const rowsResult = await client.query<BankAccountDbRow>(
    `SELECT ${COLUMNS} FROM bank_accounts ${where}
     ORDER BY ${filter.sortColumn} ${filter.sortDir}, id ASC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, filter.pageSize, (filter.page - 1) * filter.pageSize],
  );
  return { rows: rowsResult.rows.map(mapRow), total: Number(totalResult.rows[0]?.count ?? '0') };
}

export async function findBankAccountById(client: PoolClient, companyId: string, id: string): Promise<BankAccountRow | null> {
  const { rows } = await client.query<BankAccountDbRow>(`SELECT ${COLUMNS} FROM bank_accounts WHERE id = $1 AND company_id = $2`, [
    id,
    companyId,
  ]);
  return rows[0] ? mapRow(rows[0]) : null;
}

export interface InsertBankAccountInput {
  companyId: string;
  name: string;
  bankName: string | null;
  accountNumber: string;
  ifsc: string;
  branch: string | null;
  ledgerId: string;
}

export async function insertBankAccount(client: PoolClient, input: InsertBankAccountInput): Promise<BankAccountRow> {
  const { rows } = await client.query<BankAccountDbRow>(
    `INSERT INTO bank_accounts (company_id, name, bank_name, account_number, ifsc, branch, ledger_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING ${COLUMNS}`,
    [input.companyId, input.name, input.bankName, input.accountNumber, input.ifsc, input.branch, input.ledgerId],
  );
  const row = rows[0];
  if (!row) throw new Error('insertBankAccount: INSERT ... RETURNING produced no row.');
  return mapRow(row);
}

export interface UpdateBankAccountInput {
  name?: string;
  bankName?: string | null;
  accountNumber?: string;
  ifsc?: string;
  branch?: string | null;
}

export async function updateBankAccount(client: PoolClient, companyId: string, id: string, patch: UpdateBankAccountInput): Promise<BankAccountRow | null> {
  const sets: string[] = [];
  const values: unknown[] = [];
  let i = 1;
  const assign = (column: string, value: unknown): void => {
    sets.push(`${column} = $${i}`);
    values.push(value);
    i += 1;
  };
  if (patch.name !== undefined) assign('name', patch.name);
  if (patch.bankName !== undefined) assign('bank_name', patch.bankName);
  if (patch.accountNumber !== undefined) assign('account_number', patch.accountNumber);
  if (patch.ifsc !== undefined) assign('ifsc', patch.ifsc);
  if (patch.branch !== undefined) assign('branch', patch.branch);
  if (sets.length === 0) return findBankAccountById(client, companyId, id);
  sets.push('updated_at = now()');
  values.push(id, companyId);
  const { rows } = await client.query<BankAccountDbRow>(
    `UPDATE bank_accounts SET ${sets.join(', ')} WHERE id = $${i} AND company_id = $${i + 1} RETURNING ${COLUMNS}`,
    values,
  );
  return rows[0] ? mapRow(rows[0]) : null;
}

export async function updateBankAccountStatus(client: PoolClient, companyId: string, id: string, status: 'active' | 'inactive'): Promise<BankAccountRow | null> {
  const { rows } = await client.query<BankAccountDbRow>(
    `UPDATE bank_accounts SET status = $1, updated_at = now() WHERE id = $2 AND company_id = $3 RETURNING ${COLUMNS}`,
    [status, id, companyId],
  );
  return rows[0] ? mapRow(rows[0]) : null;
}

/** What statement posting needs about a bank account: its ledger and whether it is usable (T-0803). */
export interface BankAccountPostingTargetRow {
  id: string;
  status: 'active' | 'inactive';
  ledgerId: string | null;
  ledgerActive: boolean;
}

export async function findPostingTargets(client: PoolClient, companyId: string, ids: string[]): Promise<BankAccountPostingTargetRow[]> {
  if (ids.length === 0) return [];
  const { rows } = await client.query<{ id: string; status: 'active' | 'inactive'; ledger_id: string | null; ledger_active: boolean }>(
    `SELECT b.id, b.status, b.ledger_id,
            COALESCE(l.status = 'active' AND g.status = 'active', false) AS ledger_active
       FROM bank_accounts b
       LEFT JOIN ledgers l ON l.id = b.ledger_id AND l.company_id = b.company_id
       LEFT JOIN ledger_groups g ON g.id = l.group_id AND g.company_id = l.company_id
      WHERE b.company_id = $1 AND b.id = ANY($2::uuid[])`,
    [companyId, ids],
  );
  return rows.map((r) => ({ id: r.id, status: r.status, ledgerId: r.ledger_id, ledgerActive: r.ledger_active }));
}
