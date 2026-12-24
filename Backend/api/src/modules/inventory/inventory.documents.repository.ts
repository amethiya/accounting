import type { InventoryDocStatus, InventoryDocType, LotPickView, StockAdjustmentReason, StockDirection } from '@books/shared';
import type { PoolClient } from 'pg';

import type { IdempotencyInput } from '../../common/idempotency.js';

/**
 * T-1204 data access for stock transfers and stock adjustments. Plain SQL through
 * the caller's client; every statement filters `company_id` explicitly on top of
 * forced RLS (HANDOFF §9.8). No business logic. Kept in its own file (rather than a
 * section of `inventory.repository.ts`) so concurrent M14 tickets edit disjoint files.
 *
 * Table names come from the closed `TABLES` map below, never from input.
 */
const TABLES = {
  stock_transfer: { header: 'stock_transfers', lines: 'stock_transfer_lines', fk: 'transfer_id' },
  stock_adjustment: { header: 'stock_adjustments', lines: 'stock_adjustment_lines', fk: 'adjustment_id' },
} as const satisfies Record<InventoryDocType, { header: string; lines: string; fk: string }>;

export interface HeaderRow {
  id: string;
  type: InventoryDocType;
  status: InventoryDocStatus;
  version: number;
  number: string | null;
  date: string;
  narration: string | null;
  fromGodownId: string | null;
  toGodownId: string | null;
  createdBy: string;
  createdAt: string;
  postedAt: string | null;
  voidReason: string | null;
}

interface HeaderDbRow {
  id: string;
  status: InventoryDocStatus;
  version: number;
  number: string | null;
  date: string;
  narration: string | null;
  from_godown_id: string | null;
  to_godown_id: string | null;
  created_by: string;
  created_at: Date;
  posted_at: Date | null;
  void_reason: string | null;
}

const mapHeader = (type: InventoryDocType, r: HeaderDbRow): HeaderRow => ({
  id: r.id,
  type,
  status: r.status,
  version: r.version,
  number: r.number,
  date: r.date,
  narration: r.narration,
  fromGodownId: r.from_godown_id,
  toGodownId: r.to_godown_id,
  createdBy: r.created_by,
  createdAt: r.created_at.toISOString(),
  postedAt: r.posted_at ? r.posted_at.toISOString() : null,
  voidReason: r.void_reason,
});

function headerColumns(type: InventoryDocType, alias: string): string {
  const godowns = type === 'stock_transfer' ? `${alias}.from_godown_id, ${alias}.to_godown_id` : `NULL::uuid AS from_godown_id, NULL::uuid AS to_godown_id`;
  return `${alias}.id, ${alias}.status, ${alias}.version, ${alias}.number, to_char(${alias}.date, 'YYYY-MM-DD') AS date, ${alias}.narration,
          ${godowns}, ${alias}.created_by, ${alias}.created_at, ${alias}.posted_at, ${alias}.void_reason`;
}

export async function findHeader(
  client: PoolClient,
  companyId: string,
  type: InventoryDocType,
  id: string,
  forUpdate = false,
): Promise<HeaderRow | null> {
  const t = TABLES[type];
  const { rows } = await client.query<HeaderDbRow>(
    `SELECT ${headerColumns(type, 'h')} FROM ${t.header} h WHERE h.company_id = $1 AND h.id = $2${forUpdate ? ' FOR UPDATE' : ''}`,
    [companyId, id],
  );
  return rows[0] ? mapHeader(type, rows[0]) : null;
}

// ------------------------------------------------------------------- lines

export interface TransferLineRow {
  id: string;
  lineNo: number;
  itemId: string;
  quantity: string;
  narration: string | null;
  lots: LotPickView[];
}

export interface AdjustmentLineRow {
  id: string;
  lineNo: number;
  itemId: string;
  godownId: string;
  direction: StockDirection;
  quantity: string;
  unitCost: string | null;
  reason: StockAdjustmentReason;
  narration: string | null;
  lots: LotPickView[];
}

export async function listTransferLines(client: PoolClient, companyId: string, transferId: string): Promise<TransferLineRow[]> {
  const { rows } = await client.query<{ id: string; line_no: number; item_id: string; quantity: string; narration: string | null; lots: LotPickView[] }>(
    `SELECT id, line_no, item_id, quantity::text AS quantity, narration, lots
       FROM stock_transfer_lines WHERE company_id = $1 AND transfer_id = $2 ORDER BY line_no`,
    [companyId, transferId],
  );
  return rows.map((r) => ({ id: r.id, lineNo: r.line_no, itemId: r.item_id, quantity: r.quantity, narration: r.narration, lots: r.lots }));
}

export async function listAdjustmentLines(client: PoolClient, companyId: string, adjustmentId: string): Promise<AdjustmentLineRow[]> {
  const { rows } = await client.query<{
    id: string;
    line_no: number;
    item_id: string;
    godown_id: string;
    direction: StockDirection;
    quantity: string;
    unit_cost: string | null;
    reason: StockAdjustmentReason;
    narration: string | null;
    lots: LotPickView[];
  }>(
    `SELECT id, line_no, item_id, godown_id, direction, quantity::text AS quantity, unit_cost::text AS unit_cost, reason, narration, lots
       FROM stock_adjustment_lines WHERE company_id = $1 AND adjustment_id = $2 ORDER BY line_no`,
    [companyId, adjustmentId],
  );
  return rows.map((r) => ({
    id: r.id,
    lineNo: r.line_no,
    itemId: r.item_id,
    godownId: r.godown_id,
    direction: r.direction,
    quantity: r.quantity,
    unitCost: r.unit_cost,
    reason: r.reason,
    narration: r.narration,
    lots: r.lots,
  }));
}

export interface NewTransferLine {
  itemId: string;
  quantity: string;
  narration: string | null;
  lots: LotPickView[];
}

export interface NewAdjustmentLine {
  itemId: string;
  godownId: string;
  direction: StockDirection;
  quantity: string;
  unitCost: string | null;
  reason: StockAdjustmentReason;
  narration: string | null;
  lots: LotPickView[];
}

/** A draft's lines are replaced wholesale (T-1204 D8); the line guard allows it only while the header is a draft. */
export async function deleteLines(client: PoolClient, companyId: string, type: InventoryDocType, id: string): Promise<void> {
  const t = TABLES[type];
  await client.query(`DELETE FROM ${t.lines} WHERE company_id = $1 AND ${t.fk} = $2`, [companyId, id]);
}

export async function insertTransferLines(client: PoolClient, companyId: string, transferId: string, lines: NewTransferLine[]): Promise<void> {
  if (lines.length === 0) return;
  await client.query(
    `INSERT INTO stock_transfer_lines (company_id, transfer_id, line_no, item_id, quantity, narration, lots)
     SELECT $1, $2, t.ord, t.item_id, t.quantity, t.narration, t.lots
       FROM unnest($3::uuid[], $4::numeric[], $5::text[], $6::jsonb[]) WITH ORDINALITY AS t(item_id, quantity, narration, lots, ord)`,
    [companyId, transferId, lines.map((l) => l.itemId), lines.map((l) => l.quantity), lines.map((l) => l.narration), lines.map((l) => JSON.stringify(l.lots))],
  );
}

export async function insertAdjustmentLines(client: PoolClient, companyId: string, adjustmentId: string, lines: NewAdjustmentLine[]): Promise<void> {
  if (lines.length === 0) return;
  await client.query(
    `INSERT INTO stock_adjustment_lines (company_id, adjustment_id, line_no, item_id, godown_id, direction, quantity, unit_cost, reason, narration, lots)
     SELECT $1, $2, t.ord, t.item_id, t.godown_id, t.direction::stock_direction, t.quantity, t.unit_cost, t.reason::stock_adjustment_reason, t.narration, t.lots
       FROM unnest($3::uuid[], $4::uuid[], $5::text[], $6::numeric[], $7::numeric[], $8::text[], $9::text[], $10::jsonb[])
            WITH ORDINALITY AS t(item_id, godown_id, direction, quantity, unit_cost, reason, narration, lots, ord)`,
    [
      companyId,
      adjustmentId,
      lines.map((l) => l.itemId),
      lines.map((l) => l.godownId),
      lines.map((l) => l.direction),
      lines.map((l) => l.quantity),
      lines.map((l) => l.unitCost),
      lines.map((l) => l.reason),
      lines.map((l) => l.narration),
      lines.map((l) => JSON.stringify(l.lots)),
    ],
  );
}

/** The batches that really moved, written to the lines while the document is still a draft (posting does it last). */
export async function saveLineLots(client: PoolClient, companyId: string, type: InventoryDocType, lots: ReadonlyMap<string, LotPickView[]>): Promise<void> {
  if (lots.size === 0) return;
  await client.query(
    `UPDATE ${TABLES[type].lines} l SET lots = t.lots FROM unnest($2::uuid[], $3::jsonb[]) AS t(id, lots) WHERE l.company_id = $1 AND l.id = t.id`,
    [companyId, [...lots.keys()], [...lots.values()].map((v) => JSON.stringify(v))],
  );
}

// ----------------------------------------------------------------- headers

/** The document made earlier under this key. Locks the key first, so two requests at once cannot both miss it. */
export async function findByIdempotencyKey(client: PoolClient, companyId: string, type: InventoryDocType, key: string): Promise<{ id: string; hash: string } | null> {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`inventory-idem:${type}:${companyId}:${key}`]);
  const { rows } = await client.query<{ id: string; hash: string }>(
    `SELECT id, idempotency_hash AS hash FROM ${TABLES[type].header} WHERE company_id = $1 AND idempotency_key = $2`,
    [companyId, key],
  );
  return rows[0] ?? null;
}

export async function insertTransferHeader(
  client: PoolClient,
  companyId: string,
  h: { date: string; fromGodownId: string; toGodownId: string; narration: string | null; createdBy: string; idempotency?: IdempotencyInput | undefined },
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO stock_transfers (company_id, date, from_godown_id, to_godown_id, narration, created_by, idempotency_key, idempotency_hash)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [companyId, h.date, h.fromGodownId, h.toGodownId, h.narration, h.createdBy, h.idempotency?.key ?? null, h.idempotency?.hash ?? null],
  );
  return rows[0]!.id;
}

export async function insertAdjustmentHeader(
  client: PoolClient,
  companyId: string,
  h: { date: string; narration: string | null; createdBy: string; idempotency?: IdempotencyInput | undefined },
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO stock_adjustments (company_id, date, narration, created_by, idempotency_key, idempotency_hash)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [companyId, h.date, h.narration, h.createdBy, h.idempotency?.key ?? null, h.idempotency?.hash ?? null],
  );
  return rows[0]!.id;
}

/** Draft edit: new header fields, version + 1. The caller has locked the row and checked the version. */
export async function updateDraftHeader(
  client: PoolClient,
  companyId: string,
  type: InventoryDocType,
  id: string,
  h: { date: string; narration: string | null; fromGodownId?: string; toGodownId?: string; updatedBy: string },
): Promise<void> {
  const t = TABLES[type];
  if (type === 'stock_transfer') {
    await client.query(
      `UPDATE ${t.header} SET date = $3, narration = $4, from_godown_id = $5, to_godown_id = $6, updated_by = $7, updated_at = now(), version = version + 1
        WHERE company_id = $1 AND id = $2`,
      [companyId, id, h.date, h.narration, h.fromGodownId, h.toGodownId, h.updatedBy],
    );
  } else {
    await client.query(
      `UPDATE ${t.header} SET date = $3, narration = $4, updated_by = $5, updated_at = now(), version = version + 1
        WHERE company_id = $1 AND id = $2`,
      [companyId, id, h.date, h.narration, h.updatedBy],
    );
  }
}

export async function markPosted(
  client: PoolClient,
  companyId: string,
  type: InventoryDocType,
  id: string,
  p: { number: string; seriesKey: string; seriesSeq: number; financialYearId: string; postedBy: string; approvedBy: string },
): Promise<void> {
  const t = TABLES[type];
  await client.query(
    `UPDATE ${t.header}
        SET status = 'posted', number = $3, series_key = $4, series_seq = $5, financial_year_id = $6,
            posted_by = $7, approved_by = $8, posted_at = now(), updated_by = $7, updated_at = now(), version = version + 1
      WHERE company_id = $1 AND id = $2`,
    [companyId, id, p.number, p.seriesKey, p.seriesSeq, p.financialYearId, p.postedBy, p.approvedBy],
  );
}

export async function markDiscarded(client: PoolClient, companyId: string, type: InventoryDocType, id: string, by: string): Promise<void> {
  const t = TABLES[type];
  await client.query(
    `UPDATE ${t.header} SET status = 'discarded', updated_by = $3, updated_at = now(), version = version + 1 WHERE company_id = $1 AND id = $2`,
    [companyId, id, by],
  );
}

export async function markVoided(client: PoolClient, companyId: string, type: InventoryDocType, id: string, by: string, reason: string): Promise<void> {
  const t = TABLES[type];
  await client.query(
    `UPDATE ${t.header}
        SET status = 'voided', voided_by = $3, voided_at = now(), void_reason = $4, updated_by = $3, updated_at = now(), version = version + 1
      WHERE company_id = $1 AND id = $2`,
    [companyId, id, by, reason],
  );
}

// -------------------------------------------------------------------- list

export interface ListFilter {
  status?: InventoryDocStatus | undefined;
  from?: string | undefined;
  to?: string | undefined;
  godownId?: string | undefined;
  itemId?: string | undefined;
  search?: string | undefined;
  sort: 'date' | 'number';
  order: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

export interface ListedHeader extends HeaderRow {
  lineCount: number;
}

function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export async function listHeaders(
  client: PoolClient,
  companyId: string,
  type: InventoryDocType,
  f: ListFilter,
): Promise<{ rows: ListedHeader[]; total: number }> {
  const t = TABLES[type];
  const params: unknown[] = [companyId];
  const where: string[] = ['h.company_id = $1'];
  const bind = (v: unknown): string => {
    params.push(v);
    return `$${params.length}`;
  };
  if (f.status) where.push(`h.status = ${bind(f.status)}`);
  if (f.from) where.push(`h.date >= ${bind(f.from)}::date`);
  if (f.to) where.push(`h.date <= ${bind(f.to)}::date`);
  if (f.godownId) {
    const p = bind(f.godownId);
    where.push(
      type === 'stock_transfer'
        ? `(h.from_godown_id = ${p}::uuid OR h.to_godown_id = ${p}::uuid)`
        : `EXISTS (SELECT 1 FROM ${t.lines} l WHERE l.company_id = h.company_id AND l.${t.fk} = h.id AND l.godown_id = ${p}::uuid)`,
    );
  }
  if (f.itemId) {
    where.push(`EXISTS (SELECT 1 FROM ${t.lines} l WHERE l.company_id = h.company_id AND l.${t.fk} = h.id AND l.item_id = ${bind(f.itemId)}::uuid)`);
  }
  if (f.search) {
    const p = bind(`%${escapeLike(f.search)}%`);
    where.push(`(h.number ILIKE ${p} OR h.narration ILIKE ${p})`);
  }
  const dir = f.order === 'asc' ? 'ASC' : 'DESC';
  const orderBy =
    f.sort === 'number'
      ? `h.number ${dir} NULLS LAST, h.date ${dir}, h.id ${dir}`
      : `h.date ${dir}, h.created_at ${dir}, h.id ${dir}`;
  const limit = bind(f.pageSize);
  const offset = bind((f.page - 1) * f.pageSize);
  const { rows } = await client.query<HeaderDbRow & { line_count: string; total: string }>(
    `SELECT ${headerColumns(type, 'h')},
            (SELECT count(*) FROM ${t.lines} l WHERE l.company_id = h.company_id AND l.${t.fk} = h.id)::text AS line_count,
            count(*) OVER ()::text AS total
       FROM ${t.header} h
      WHERE ${where.join(' AND ')}
      ORDER BY ${orderBy}
      LIMIT ${limit} OFFSET ${offset}`,
    params,
  );
  return {
    rows: rows.map((r) => ({ ...mapHeader(type, r), lineCount: Number.parseInt(r.line_count, 10) })),
    total: rows[0] ? Number.parseInt(rows[0].total, 10) : 0,
  };
}

// ----------------------------------------------------------------- helpers

export async function listUserNames(client: PoolClient, ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const { rows } = await client.query<{ id: string; full_name: string }>(`SELECT id, full_name FROM users WHERE id = ANY($1::uuid[])`, [unique]);
  return new Map(rows.map((r) => [r.id, r.full_name]));
}

export async function today(client: PoolClient): Promise<string> {
  const { rows } = await client.query<{ d: string }>(`SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date)::text AS d`);
  return rows[0]!.d;
}

/** Document id -> number for the item ledger's label lookup (T-1203 D6): one query per page. */
export async function documentNumbers(client: PoolClient, companyId: string, type: InventoryDocType, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const t = TABLES[type];
  const { rows } = await client.query<{ id: string; number: string }>(
    `SELECT id, number FROM ${t.header} WHERE company_id = $1 AND id = ANY($2::uuid[]) AND number IS NOT NULL`,
    [companyId, ids],
  );
  return new Map(rows.map((r) => [r.id, r.number]));
}

/** T-2003: draft stock documents dated in the range, for the year-end checklist. */
export async function listDraftsInRange(client: PoolClient, companyId: string, from: string, to: string): Promise<{ docType: 'stock_transfer' | 'stock_adjustment'; id: string }[]> {
  const { rows } = await client.query<{ doc_type: 'stock_transfer' | 'stock_adjustment'; id: string }>(
    `SELECT 'stock_transfer' AS doc_type, id FROM stock_transfers WHERE company_id = $1 AND status = 'draft' AND date BETWEEN $2::date AND $3::date
     UNION ALL
     SELECT 'stock_adjustment', id FROM stock_adjustments WHERE company_id = $1 AND status = 'draft' AND date BETWEEN $2::date AND $3::date`,
    [companyId, from, to],
  );
  return rows.map((r) => ({ docType: r.doc_type, id: r.id }));
}
