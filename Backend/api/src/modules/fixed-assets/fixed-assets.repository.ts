import type { AssetBody, AssetCategoryBody, AssetCategoryView, AssetListQuery, AssetTemplateView, AssetView, DepreciationMethod, DepreciationRunView, Paginated } from '@books/shared';
import type { PoolClient } from 'pg';

import { isoTime, likeTerm, pageQuery } from '../../common/module-kit.js';

/** Fixed-asset data access. Every query filters `company_id`. Ledger and party names are read for display only. */
type Db = { client: PoolClient; companyId: string };

export async function listTemplates(client: PoolClient, today: string): Promise<AssetTemplateView[]> {
  const { rows } = await client.query<AssetTemplateView & { sort_order: number }>(
    `SELECT DISTINCT ON (sort_order, key) key, name_en AS "nameEn", name_hi AS "nameHi", trim_scale(life_years)::text AS "lifeYears",
            trim_scale(residual_percent)::text AS "residualPercent", trim_scale(tax_rate)::text AS "taxRate", effective_from::text AS "effectiveFrom", sort_order
       FROM asset_category_templates WHERE effective_from <= greatest($1::date, '2026-04-01'::date)
      ORDER BY sort_order, key, effective_from DESC`,
    [today],
  );
  return rows.map(({ sort_order: _sort, ...t }) => t);
}

// ------------------------------------------------------------------ categories

interface CategoryRow {
  id: string;
  name: string;
  method: DepreciationMethod;
  life_years: string;
  residual_percent: string;
  wdv_rate: string | null;
  tax_rate: string | null;
  asset_ledger_id: string;
  ledger_name: string;
  asset_count: number;
  version: number;
}
const CATEGORY_SQL = `SELECT c.id, c.name, c.method, trim_scale(c.life_years)::text AS life_years, trim_scale(c.residual_percent)::text AS residual_percent,
    trim_scale(c.wdv_rate)::text AS wdv_rate, trim_scale(c.tax_rate)::text AS tax_rate, c.asset_ledger_id, l.name AS ledger_name, c.version,
    (SELECT count(*)::int FROM fixed_assets a WHERE a.company_id = c.company_id AND a.category_id = c.id) AS asset_count
  FROM asset_categories c JOIN ledgers l ON l.company_id = c.company_id AND l.id = c.asset_ledger_id WHERE c.company_id = $1`;
const mapCategory = (r: CategoryRow): AssetCategoryView => ({
  id: r.id,
  name: r.name,
  method: r.method,
  lifeYears: r.life_years,
  residualPercent: r.residual_percent,
  wdvRate: r.wdv_rate,
  taxRate: r.tax_rate,
  assetLedger: { id: r.asset_ledger_id, name: r.ledger_name },
  assetCount: r.asset_count,
  version: r.version,
});

export async function listCategories(db: Db): Promise<AssetCategoryView[]> {
  const { rows } = await db.client.query<CategoryRow>(`${CATEGORY_SQL} ORDER BY lower(c.name)`, [db.companyId]);
  return rows.map(mapCategory);
}
export async function findCategory(db: Db, id: string): Promise<AssetCategoryView | null> {
  const { rows } = await db.client.query<CategoryRow>(`${CATEGORY_SQL} AND c.id = $2`, [db.companyId, id]);
  return rows[0] ? mapCategory(rows[0]) : null;
}
export async function insertCategory(db: Db, b: AssetCategoryBody & { assetLedgerId: string }, userId: string): Promise<string> {
  const { rows } = await db.client.query<{ id: string }>(
    `INSERT INTO asset_categories (company_id, name, method, life_years, residual_percent, wdv_rate, tax_rate, asset_ledger_id, created_by, updated_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9) RETURNING id`,
    [db.companyId, b.name, b.method, b.lifeYears, b.residualPercent, b.wdvRate, b.taxRate, b.assetLedgerId, userId],
  );
  return rows[0]!.id;
}
export async function updateCategory(db: Db, id: string, b: Omit<AssetCategoryBody, 'assetLedgerId'>, userId: string): Promise<void> {
  await db.client.query(
    `UPDATE asset_categories SET name = $3, method = $4, life_years = $5, residual_percent = $6, wdv_rate = $7, tax_rate = $8,
            updated_by = $9, updated_at = now(), version = version + 1 WHERE company_id = $1 AND id = $2`,
    [db.companyId, id, b.name, b.method, b.lifeYears, b.residualPercent, b.wdvRate, b.taxRate, userId],
  );
}

// ------------------------------------------------------------------ assets

/** Charged so far: the opening figure plus every entry that is not undone. */
const CHARGED = `LATERAL (SELECT a.opening_accumulated + COALESCE(sum(e.amount), 0) AS accumulated, COALESCE(max(e.to_date), a.opening_as_of) AS charged_up_to, count(e.id)::int AS entry_count
    FROM depreciation_entries e WHERE e.company_id = a.company_id AND e.asset_id = a.id AND e.voided_at IS NULL) d`;

interface AssetRow {
  id: string;
  code: string;
  name: string;
  category_id: string;
  category_name: string;
  status: 'active' | 'disposed';
  purchase_date: string;
  put_to_use_date: string;
  cost: string;
  accumulated: string;
  charged_up_to: string | null;
  version: number;
}
const mapAsset = (r: AssetRow): AssetView => ({
  id: r.id,
  code: r.code,
  name: r.name,
  category: { id: r.category_id, name: r.category_name },
  status: r.status,
  purchaseDate: r.purchase_date,
  putToUseDate: r.put_to_use_date,
  cost: r.cost,
  accumulated: r.accumulated,
  bookValue: (r as AssetRow & { book_value: string }).book_value,
  depreciatedUpTo: r.charged_up_to,
  version: r.version,
});
const ASSET_COLUMNS = `a.id, a.code, a.name, a.category_id, c.name AS category_name, a.status, a.purchase_date::text AS purchase_date, a.put_to_use_date::text AS put_to_use_date,
  a.cost::text AS cost, d.accumulated::text AS accumulated, (a.cost - d.accumulated)::text AS book_value, d.charged_up_to::text AS charged_up_to, a.version`;
const ASSET_FROM = `FROM fixed_assets a JOIN asset_categories c ON c.company_id = a.company_id AND c.id = a.category_id, ${CHARGED}`;

export async function listAssets(db: Db, q: AssetListQuery): Promise<Paginated<AssetView>> {
  return pageQuery<AssetRow, AssetView>(
    db,
    q,
    `SELECT ${ASSET_COLUMNS}, count(*) OVER ()::text AS total_rows ${ASSET_FROM}
      WHERE a.company_id = $1 AND ($2 = 'all' OR a.status = $2) AND ($3::uuid IS NULL OR a.category_id = $3::uuid)
        AND ($4::text IS NULL OR a.name ILIKE $4 OR a.code ILIKE $4 OR a.serial_number ILIKE $4)
      ORDER BY a.code DESC`,
    [db.companyId, q.status, q.categoryId ?? null, likeTerm(q.search)],
    mapAsset,
  );
}

export interface AssetRecord extends AssetView {
  residualValue: string;
  method: DepreciationMethod;
  lifeYears: string;
  wdvRate: string | null;
  openingAccumulated: string;
  openingAsOf: string | null;
  supplier: { id: string; name: string } | null;
  location: string | null;
  serialNumber: string | null;
  notes: string | null;
  assetLedgerId: string;
  entryCount: number;
  disposedOn: string | null;
  saleAmount: string | null;
  gainOrLoss: string | null;
  disposalReason: string | null;
  disposalVoucherId: string | null;
}

const RECORD_SQL = `SELECT ${ASSET_COLUMNS}, a.residual_value::text AS "residualValue", a.method, trim_scale(a.life_years)::text AS "lifeYears", trim_scale(a.wdv_rate)::text AS "wdvRate",
    a.opening_accumulated::text AS "openingAccumulated", a.opening_as_of::text AS "openingAsOf", a.supplier_id, p.name AS supplier_name, a.location, a.serial_number AS "serialNumber",
    a.notes, c.asset_ledger_id AS "assetLedgerId", d.entry_count AS "entryCount", a.disposed_on::text AS "disposedOn", a.sale_amount::text AS "saleAmount",
    a.gain_or_loss::text AS "gainOrLoss", a.disposal_reason AS "disposalReason", a.disposal_voucher_id AS "disposalVoucherId"
  FROM fixed_assets a JOIN asset_categories c ON c.company_id = a.company_id AND c.id = a.category_id
  LEFT JOIN parties p ON p.company_id = a.company_id AND p.id = a.supplier_id, ${CHARGED} WHERE a.company_id = $1`;
type RecordRow = AssetRow & Omit<AssetRecord, keyof AssetView | 'supplier'> & { supplier_id: string | null; supplier_name: string | null };
const mapRecord = (r: RecordRow): AssetRecord => ({ ...r, ...mapAsset(r), supplier: r.supplier_id ? { id: r.supplier_id, name: r.supplier_name ?? '' } : null });

export async function findAsset(db: Db, id: string): Promise<AssetRecord | null> {
  const { rows } = await db.client.query<RecordRow>(`${RECORD_SQL} AND a.id = $2`, [db.companyId, id]);
  return rows[0] ? mapRecord(rows[0]) : null;
}
export async function listActiveRecords(db: Db): Promise<AssetRecord[]> {
  const { rows } = await db.client.query<RecordRow>(`${RECORD_SQL} AND a.status = 'active' ORDER BY a.code`, [db.companyId]);
  return rows.map(mapRecord);
}
/** Serialises depreciation runs and disposals of one company. */
export async function lockRegister(db: Db): Promise<void> {
  await db.client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`fixed-assets:${db.companyId}`]);
}

const ASSET_FIELDS: [keyof AssetBody, string][] = [
  ['name', 'name'],
  ['categoryId', 'category_id'],
  ['purchaseDate', 'purchase_date'],
  ['putToUseDate', 'put_to_use_date'],
  ['cost', 'cost'],
  ['residualValue', 'residual_value'],
  ['method', 'method'],
  ['lifeYears', 'life_years'],
  ['wdvRate', 'wdv_rate'],
  ['openingAccumulated', 'opening_accumulated'],
  ['openingAsOf', 'opening_as_of'],
  ['supplierId', 'supplier_id'],
  ['location', 'location'],
  ['serialNumber', 'serial_number'],
  ['notes', 'notes'],
];

export async function insertAsset(db: Db, code: string, b: AssetBody, userId: string): Promise<string> {
  const values = ASSET_FIELDS.map(([key]) => b[key]);
  const { rows } = await db.client.query<{ id: string }>(
    `INSERT INTO fixed_assets (company_id, code, created_by, updated_by, ${ASSET_FIELDS.map(([, c]) => c).join(', ')})
     VALUES ($1, $2, $3, $3, ${ASSET_FIELDS.map((_, i) => `$${i + 4}`).join(', ')}) RETURNING id`,
    [db.companyId, code, userId, ...values],
  );
  return rows[0]!.id;
}
export async function updateAsset(db: Db, id: string, b: AssetBody, userId: string): Promise<void> {
  await db.client.query(
    `UPDATE fixed_assets SET ${ASSET_FIELDS.map(([, c], i) => `${c} = $${i + 4}`).join(', ')}, updated_by = $3, updated_at = now(), version = version + 1
      WHERE company_id = $1 AND id = $2`,
    [db.companyId, id, userId, ...ASSET_FIELDS.map(([key]) => b[key])],
  );
}

export async function summary(db: Db) {
  const { rows } = await db.client.query<{ n: number; cost: string; accumulated: string; book: string; last: string | null }>(
    `SELECT count(*)::int AS n, COALESCE(sum(a.cost), 0)::numeric(18,2)::text AS cost, COALESCE(sum(d.accumulated), 0)::numeric(18,2)::text AS accumulated,
            COALESCE(sum(a.cost - d.accumulated), 0)::numeric(18,2)::text AS book,
            (SELECT max(to_date)::text FROM depreciation_runs WHERE company_id = $1 AND status = 'posted') AS last
       FROM fixed_assets a, ${CHARGED} WHERE a.company_id = $1 AND a.status = 'active'`,
    [db.companyId],
  );
  const r = rows[0]!;
  return { activeCount: r.n, cost: r.cost, accumulated: r.accumulated, bookValue: r.book, lastRunTo: r.last };
}

// ------------------------------------------------------------------ depreciation

export interface EntryRow {
  id: string;
  fromDate: string;
  toDate: string;
  amount: string;
  bookValueAfter: string;
  voucherId: string | null;
  onDisposal: boolean;
}
export async function listEntries(db: Db, assetId: string): Promise<EntryRow[]> {
  const { rows } = await db.client.query<EntryRow>(
    `SELECT e.id, e.from_date::text AS "fromDate", e.to_date::text AS "toDate", e.amount::text AS amount, e.book_value_after::text AS "bookValueAfter",
            COALESCE(r.voucher_id, a.disposal_voucher_id) AS "voucherId", e.on_disposal AS "onDisposal"
       FROM depreciation_entries e JOIN fixed_assets a ON a.company_id = e.company_id AND a.id = e.asset_id
       LEFT JOIN depreciation_runs r ON r.company_id = e.company_id AND r.id = e.run_id
      WHERE e.company_id = $1 AND e.asset_id = $2 AND e.voided_at IS NULL ORDER BY e.from_date`,
    [db.companyId, assetId],
  );
  return rows;
}
/** Depreciation charged on days before `date`, per asset (entries only). */
export async function chargedBefore(db: Db, bounds: { assetId: string; before: string }[]): Promise<Map<string, string>> {
  if (bounds.length === 0) return new Map();
  const { rows } = await db.client.query<{ asset_id: string; total: string }>(
    `SELECT b.asset_id, COALESCE(sum(e.amount), 0)::text AS total FROM unnest($2::uuid[], $3::date[]) AS b(asset_id, before)
       LEFT JOIN depreciation_entries e ON e.company_id = $1 AND e.asset_id = b.asset_id AND e.voided_at IS NULL AND e.to_date < b.before
      GROUP BY b.asset_id`,
    [db.companyId, bounds.map((b) => b.assetId), bounds.map((b) => b.before)],
  );
  return new Map(rows.map((r) => [r.asset_id, r.total]));
}
export async function insertRun(db: Db, toDate: string, total: string, userId: string): Promise<string> {
  const { rows } = await db.client.query<{ id: string }>(`INSERT INTO depreciation_runs (company_id, to_date, total, created_by) VALUES ($1, $2, $3, $4) RETURNING id`, [db.companyId, toDate, total, userId]);
  return rows[0]!.id;
}
export async function setRunVoucher(db: Db, id: string, voucherId: string): Promise<void> {
  await db.client.query(`UPDATE depreciation_runs SET voucher_id = $3 WHERE company_id = $1 AND id = $2`, [db.companyId, id, voucherId]);
}
export async function insertEntry(db: Db, e: { assetId: string; runId: string | null; from: string; to: string; amount: string; bookValueAfter: string }): Promise<void> {
  await db.client.query(
    `INSERT INTO depreciation_entries (company_id, asset_id, run_id, on_disposal, from_date, to_date, amount, book_value_after) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [db.companyId, e.assetId, e.runId, e.runId === null, e.from, e.to, e.amount, e.bookValueAfter],
  );
}
interface RunRow {
  id: string;
  to_date: string;
  total: string;
  asset_count: number;
  status: 'posted' | 'voided';
  voucher_id: string | null;
  can_undo: boolean;
  version: number;
  created_at: Date;
}
const mapRun = (r: RunRow): DepreciationRunView => ({
  id: r.id,
  toDate: r.to_date,
  total: r.total,
  assetCount: r.asset_count,
  status: r.status,
  voucherId: r.voucher_id,
  canUndo: r.can_undo,
  version: r.version,
  createdAt: isoTime(r.created_at),
});
/** A run can be undone while no later charge exists for any of its assets (a later run, or a disposal). */
const RUN_SQL = `SELECT r.id, r.to_date::text AS to_date, r.total::text AS total, r.status, r.voucher_id, r.version, r.created_at,
    (SELECT count(*)::int FROM depreciation_entries e WHERE e.company_id = r.company_id AND e.run_id = r.id) AS asset_count,
    r.status = 'posted' AND NOT EXISTS (SELECT 1 FROM depreciation_runs n WHERE n.company_id = r.company_id AND n.status = 'posted' AND n.to_date > r.to_date)
      AND NOT EXISTS (SELECT 1 FROM depreciation_entries e JOIN fixed_assets a ON a.company_id = e.company_id AND a.id = e.asset_id
                       WHERE e.company_id = r.company_id AND e.run_id = r.id AND a.status = 'disposed') AS can_undo
  FROM depreciation_runs r WHERE r.company_id = $1`;
export async function listRuns(db: Db): Promise<DepreciationRunView[]> {
  const { rows } = await db.client.query<RunRow>(`${RUN_SQL} ORDER BY r.created_at DESC LIMIT 200`, [db.companyId]);
  return rows.map(mapRun);
}
export async function findRun(db: Db, id: string): Promise<DepreciationRunView | null> {
  const { rows } = await db.client.query<RunRow>(`${RUN_SQL} AND r.id = $2`, [db.companyId, id]);
  return rows[0] ? mapRun(rows[0]) : null;
}
export async function voidRun(db: Db, id: string, reason: string): Promise<void> {
  await db.client.query(`UPDATE depreciation_runs SET status = 'voided', void_reason = $3, version = version + 1 WHERE company_id = $1 AND id = $2`, [db.companyId, id, reason]);
  await db.client.query(`UPDATE depreciation_entries SET voided_at = now() WHERE company_id = $1 AND run_id = $2 AND voided_at IS NULL`, [db.companyId, id]);
}

// ------------------------------------------------------------------ disposal

export async function markDisposed(db: Db, id: string, d: { date: string; saleAmount: string; gainOrLoss: string; reason: string | null; voucherId: string }, userId: string): Promise<void> {
  await db.client.query(
    `UPDATE fixed_assets SET status = 'disposed', disposed_on = $3, sale_amount = $4, gain_or_loss = $5, disposal_reason = $6, disposal_voucher_id = $7,
            updated_by = $8, updated_at = now(), version = version + 1 WHERE company_id = $1 AND id = $2`,
    [db.companyId, id, d.date, d.saleAmount, d.gainOrLoss, d.reason, d.voucherId, userId],
  );
}
export async function clearDisposal(db: Db, id: string, userId: string): Promise<void> {
  await db.client.query(
    `UPDATE fixed_assets SET status = 'active', disposed_on = NULL, sale_amount = NULL, gain_or_loss = NULL, disposal_reason = NULL, disposal_voucher_id = NULL,
            updated_by = $3, updated_at = now(), version = version + 1 WHERE company_id = $1 AND id = $2`,
    [db.companyId, id, userId],
  );
  await db.client.query(`UPDATE depreciation_entries SET voided_at = now() WHERE company_id = $1 AND asset_id = $2 AND on_disposal AND voided_at IS NULL`, [db.companyId, id]);
}

// ------------------------------------------------------------------ income-tax blocks

export async function taxOpenings(db: Db): Promise<{ fyStart: string; rate: string; opening: string }[]> {
  const { rows } = await db.client.query<{ fyStart: string; rate: string; opening: string }>(
    `SELECT fy_start::text AS "fyStart", trim_scale(rate)::text AS rate, opening::text AS opening FROM asset_tax_openings WHERE company_id = $1 ORDER BY fy_start`,
    [db.companyId],
  );
  return rows;
}
export async function upsertTaxOpening(db: Db, o: { fyStart: string; rate: string; opening: string }, userId: string): Promise<void> {
  await db.client.query(
    `INSERT INTO asset_tax_openings (company_id, fy_start, rate, opening, updated_by) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (company_id, fy_start, rate) DO UPDATE SET opening = EXCLUDED.opening, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [db.companyId, o.fyStart, o.rate, o.opening, userId],
  );
}
export interface TaxAssetRow {
  rate: string;
  cost: string;
  putToUseDate: string;
  disposedOn: string | null;
  saleAmount: string;
}
export async function taxAssets(db: Db): Promise<TaxAssetRow[]> {
  const { rows } = await db.client.query<TaxAssetRow>(
    `SELECT trim_scale(c.tax_rate)::text AS rate, a.cost::text AS cost, a.put_to_use_date::text AS "putToUseDate", a.disposed_on::text AS "disposedOn", COALESCE(a.sale_amount, 0)::text AS "saleAmount"
       FROM fixed_assets a JOIN asset_categories c ON c.company_id = a.company_id AND c.id = a.category_id
      WHERE a.company_id = $1 AND c.tax_rate IS NOT NULL`,
    [db.companyId],
  );
  return rows;
}
