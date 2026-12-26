import type { PurchaseDocStatus, PurchaseDocType, PurchaseIssue } from '@books/shared';
import { Decimal } from 'decimal.js';
import type { PoolClient } from 'pg';

import type { PurchaseCtx } from './purchase.types.js';
import { AppError } from '../../common/errors.js';

/**
 * T-1402 D9: links between purchase documents (purchase order -> bill -> debit note). Used by the
 * bill service now and by T-1404 and T-1405 later. Quantities are decimal.js, never numbers
 * (HANDOFF section 9.7). Every query filters `company_id`.
 */

/** Which document types a line may be converted into, per source type. */
export const ALLOWED_TARGETS: Readonly<Record<PurchaseDocType, readonly PurchaseDocType[]>> = {
  purchase_order: ['purchase_bill'],
  purchase_bill: ['debit_note'],
  debit_note: [],
};

/** A source document must be in this status to be converted from. */
const CONVERTIBLE_STATUS: Readonly<Record<PurchaseDocType, PurchaseDocStatus>> = {
  purchase_order: 'issued',
  purchase_bill: 'posted',
  debit_note: 'posted',
};

export interface SourceLineRow {
  lineId: string;
  documentId: string;
  docType: PurchaseDocType;
  status: PurchaseDocStatus;
  number: string | null;
  supplierId: string;
  itemId: string;
  unit: string;
  unitFactor: string;
  quantity: string | null;
  taxableAmount: string;
}

export async function findSourceLines(client: PoolClient, companyId: string, lineIds: string[]): Promise<Map<string, SourceLineRow>> {
  const out = new Map<string, SourceLineRow>();
  if (lineIds.length === 0) return out;
  const { rows } = await client.query<{
    line_id: string;
    document_id: string;
    doc_type: PurchaseDocType;
    status: PurchaseDocStatus;
    number: string | null;
    supplier_id: string;
    item_id: string;
    unit: string;
    unit_factor: string;
    quantity: string | null;
    taxable_amount: string;
  }>(
    `SELECT l.id AS line_id, d.id AS document_id, d.doc_type, d.status, d.number, d.supplier_id, l.item_id, l.unit, trim_scale(l.unit_factor)::text AS unit_factor,
            l.quantity::text AS quantity, l.taxable_amount::text AS taxable_amount
       FROM purchase_document_lines l
       JOIN purchase_documents d ON d.company_id = l.company_id AND d.id = l.document_id
      WHERE l.company_id = $1 AND l.id = ANY($2::uuid[])`,
    [companyId, lineIds],
  );
  for (const r of rows) {
    out.set(r.line_id, {
      lineId: r.line_id,
      documentId: r.document_id,
      docType: r.doc_type,
      status: r.status,
      number: r.number,
      supplierId: r.supplier_id,
      itemId: r.item_id,
      unit: r.unit,
      unitFactor: r.unit_factor,
      quantity: r.quantity,
      taxableAmount: r.taxable_amount,
    });
  }
  return out;
}

export interface Remaining {
  quantity: Decimal | null;
  free: Decimal;
  taxable: Decimal;
}

/**
 * Source quantity minus the quantity of every line that references it from a document that is
 * not discarded or voided (drafts count, so two drafts cannot both take the same quantity).
 * `excludeDocumentId` leaves out the document being checked. `finalOnly` counts only issued and
 * posted documents: the check that blocks a submit, post or issue must let the first of two
 * competing drafts win (the sources are locked, so the loser sees the winner as final), while
 * the draft warning still counts drafts.
 */
export async function remainingForSourceLines(
  client: PoolClient,
  companyId: string,
  sourceLineIds: string[],
  opts: { excludeDocumentId?: string; finalOnly?: boolean } = {},
): Promise<Map<string, Remaining>> {
  const out = new Map<string, Remaining>();
  if (sourceLineIds.length === 0) return out;
  const { rows } = await client.query<{ id: string; quantity: string | null; free_quantity: string; taxable_amount: string; used_qty: string; used_free: string; used_taxable: string }>(
    `SELECT s.id, s.quantity::text AS quantity, s.free_quantity::text AS free_quantity, COALESCE(u.f, 0)::text AS used_free, s.taxable_amount::text AS taxable_amount,
            COALESCE(u.q, 0)::text AS used_qty, COALESCE(u.t, 0)::text AS used_taxable
       FROM purchase_document_lines s
       LEFT JOIN LATERAL (
         SELECT sum(c.quantity) AS q, sum(c.free_quantity) AS f, sum(c.taxable_amount) AS t
           FROM purchase_document_lines c
           JOIN purchase_documents d ON d.company_id = c.company_id AND d.id = c.document_id
          WHERE c.company_id = s.company_id AND c.source_line_id = s.id
            AND CASE WHEN $4::boolean THEN d.status IN ('issued', 'posted') ELSE d.status NOT IN ('discarded', 'voided') END
            AND ($3::uuid IS NULL OR d.id <> $3::uuid)
       ) u ON true
      WHERE s.company_id = $1 AND s.id = ANY($2::uuid[])`,
    [companyId, sourceLineIds, opts.excludeDocumentId ?? null, opts.finalOnly ?? false],
  );
  for (const r of rows) {
    out.set(r.id, {
      quantity: r.quantity === null ? null : new Decimal(r.quantity).minus(r.used_qty),
      free: new Decimal(r.free_quantity).minus(r.used_free),
      taxable: new Decimal(r.taxable_amount).minus(r.used_taxable),
    });
  }
  return out;
}

/** Locks the given source documents FOR UPDATE in ascending id order (deadlock-free), before a remaining check. */
export async function lockSourceDocuments(client: PoolClient, companyId: string, documentIds: string[]): Promise<void> {
  const ids = [...new Set(documentIds)].sort();
  if (ids.length === 0) return;
  await client.query(`SELECT id FROM purchase_documents WHERE company_id = $1 AND id = ANY($2::uuid[]) ORDER BY id FOR UPDATE`, [companyId, ids]);
}

export interface LineLink {
  lineNo: number;
  sourceLineId: string | null | undefined;
  itemId: string;
}

/**
 * Save-time check of a document's links: the pair is allowed, the source is convertible and of
 * the same supplier, and the source line is for the same item. Returns the source rows by line id.
 */
export async function resolveSources(
  ctx: PurchaseCtx,
  targetType: PurchaseDocType,
  supplierId: string,
  lines: LineLink[],
): Promise<Map<string, SourceLineRow>> {
  const ids = lines.map((l) => l.sourceLineId).filter((x): x is string => !!x);
  const found = await findSourceLines(ctx.client, ctx.companyId, ids);
  for (const line of lines) {
    if (!line.sourceLineId) continue;
    const src = found.get(line.sourceLineId);
    if (!src) throw new AppError('PURCHASE_CONVERSION_LINE_MISMATCH', { lineNo: line.lineNo });
    // No dedicated "target invalid" reason exists in the catalog: a pair that is not allowed is an unusable source.
    if (!ALLOWED_TARGETS[src.docType].includes(targetType)) throw new AppError('PURCHASE_CONVERSION_SOURCE_INVALID', { documentId: src.documentId });
    if (src.status !== CONVERTIBLE_STATUS[src.docType] || src.supplierId !== supplierId) {
      throw new AppError('PURCHASE_CONVERSION_SOURCE_INVALID', { documentId: src.documentId });
    }
    if (src.itemId !== line.itemId) throw new AppError('PURCHASE_CONVERSION_LINE_MISMATCH', { lineNo: line.lineNo });
  }
  return found;
}

/**
 * The remaining-quantity check for a document's linked lines. Returns one issue per line that
 * exceeds what is left on its source. The caller decides blocking (post, issue) or warning (a draft).
 */
export async function conversionIssues(
  ctx: PurchaseCtx,
  documentId: string,
  lines: Array<{ lineNo: number; quantity: string | null; sourceLineId: string | null }>,
  opts: { finalOnly?: boolean } = {},
): Promise<PurchaseIssue[]> {
  const linked = lines.filter((l): l is typeof l & { sourceLineId: string } => !!l.sourceLineId);
  if (linked.length === 0) return [];
  const remaining = await remainingForSourceLines(ctx.client, ctx.companyId, linked.map((l) => l.sourceLineId), { excludeDocumentId: documentId, finalOnly: opts.finalOnly ?? false });
  const issues: PurchaseIssue[] = [];
  // Several lines of this document may take from the same source line: they share what is left.
  const taken = new Map<string, Decimal>();
  for (const line of linked) {
    const left = remaining.get(line.sourceLineId);
    if (!left || left.quantity === null || line.quantity === null) continue;
    const already = taken.get(line.sourceLineId) ?? new Decimal(0);
    const free = left.quantity.minus(already);
    if (new Decimal(line.quantity).gt(free)) {
      issues.push({ code: 'PURCHASE_CONVERSION_EXCEEDS_REMAINING', params: { lineNo: line.lineNo, remaining: Decimal.max(free, 0).toFixed(4) }, lineNo: line.lineNo });
    }
    taken.set(line.sourceLineId, already.plus(line.quantity));
  }
  return issues;
}

export interface DocumentLinks {
  sources: Array<{ id: string; docType: PurchaseDocType; number: string | null }>;
  targets: Array<{ id: string; docType: PurchaseDocType; number: string | null; status: PurchaseDocStatus }>;
}

/** The documents this one was made from and the documents made from it (line links, and debit notes by `original_bill_id`). */
export async function linksFor(client: PoolClient, companyId: string, documentId: string): Promise<DocumentLinks> {
  const sources = await client.query<{ id: string; doc_type: PurchaseDocType; number: string | null }>(
    `SELECT DISTINCT d.id, d.doc_type, d.number
       FROM purchase_document_lines l
       JOIN purchase_documents d ON d.company_id = l.company_id AND d.id = l.source_document_id
      WHERE l.company_id = $1 AND l.document_id = $2
      ORDER BY d.id`,
    [companyId, documentId],
  );
  const targets = await client.query<{ id: string; doc_type: PurchaseDocType; number: string | null; status: PurchaseDocStatus }>(
    `SELECT d.id, d.doc_type, d.number, d.status
       FROM purchase_documents d
      WHERE d.company_id = $1
        AND (d.original_bill_id = $2
             OR EXISTS (SELECT 1 FROM purchase_document_lines l WHERE l.company_id = d.company_id AND l.document_id = d.id AND l.source_document_id = $2))
      ORDER BY d.created_at, d.id`,
    [companyId, documentId],
  );
  return {
    sources: sources.rows.map((r) => ({ id: r.id, docType: r.doc_type, number: r.number })),
    targets: targets.rows.map((r) => ({ id: r.id, docType: r.doc_type, number: r.number, status: r.status })),
  };
}

/** Per source line: the quantity and taxable amount already taken by live documents, split by the taking document's type. */
export async function consumptionByType(
  client: PoolClient,
  companyId: string,
  sourceLineIds: string[],
): Promise<Map<string, Map<PurchaseDocType, { quantity: Decimal; free: Decimal; taxable: Decimal; postedQuantity: Decimal }>>> {
  const out = new Map<string, Map<PurchaseDocType, { quantity: Decimal; free: Decimal; taxable: Decimal; postedQuantity: Decimal }>>();
  if (sourceLineIds.length === 0) return out;
  const { rows } = await client.query<{ source_line_id: string; doc_type: PurchaseDocType; q: string; f: string; t: string; pq: string }>(
    `SELECT c.source_line_id, d.doc_type, COALESCE(sum(c.quantity), 0)::text AS q, sum(c.free_quantity)::text AS f, sum(c.taxable_amount)::text AS t,
            COALESCE(sum(c.quantity) FILTER (WHERE d.status = 'posted'), 0)::text AS pq
       FROM purchase_document_lines c
       JOIN purchase_documents d ON d.company_id = c.company_id AND d.id = c.document_id
      WHERE c.company_id = $1 AND c.source_line_id = ANY($2::uuid[]) AND d.status NOT IN ('discarded', 'voided')
      GROUP BY c.source_line_id, d.doc_type`,
    [companyId, sourceLineIds],
  );
  for (const r of rows) {
    const byType = out.get(r.source_line_id) ?? new Map();
    byType.set(r.doc_type, { quantity: new Decimal(r.q), free: new Decimal(r.f), taxable: new Decimal(r.t), postedQuantity: new Decimal(r.pq) });
    out.set(r.source_line_id, byType);
  }
  return out;
}
