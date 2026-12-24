import type { InventoryDocType, ReviewSnapshot } from '@books/shared';

import * as docRepo from './inventory.documents.repository.js';
import { discardDocument, loadDoc, postDocument, validateDocument, type AdjustmentDoc, type StockDoc, type TransferDoc } from './inventory.documents.service.js';
import { lotsLabel } from './inventory.lots.rules.js';
import * as repo from './inventory.repository.js';
import type { InventoryCtx } from './inventory.types.js';
import { AppError } from '../../common/errors.js';
import * as mastersService from '../masters/masters.service.js';
import { registerReviewAdapter, type ReviewAdapter, type ReviewCtx } from '../review/review.service.js';

/**
 * T-1205 D1-D4: the review adapters for stock transfers and stock adjustments. The document is
 * the stock document itself (`documentId` = its id, `documentVersion` = its `version`), numbered
 * on approval (a draft has no number, T-1204 D1). Approval writes the stock ledger through
 * T-1204's `postDocument` inside the engine's transaction. These types post no voucher, so
 * `toVoucher` is null and the item ends `approved`. Snapshots and summaries carry quantities,
 * never money (Q-INV-08 A): the submitter may be a Store User.
 */

const inventoryCtx = (ctx: ReviewCtx): InventoryCtx => ({ client: ctx.client, companyId: ctx.companyId, actor: ctx.actor });

async function loadHeader(ctx: ReviewCtx, type: InventoryDocType, id: string, lock: boolean): Promise<docRepo.HeaderRow> {
  const header = await docRepo.findHeader(ctx.client, ctx.companyId, type, id, lock);
  if (!header) throw new AppError('REVIEW_DOCUMENT_NOT_FOUND');
  return header;
}

interface Named {
  id: string;
  name: string;
}

async function godownNames(ctx: ReviewCtx, ids: string[]): Promise<Map<string, string>> {
  const rows = await repo.findGodownsByIds(ctx.client, ctx.companyId, [...new Set(ids)]);
  return new Map(rows.map((g) => [g.id, g.name]));
}

async function itemLabels(ctx: ReviewCtx, ids: string[]): Promise<Map<string, string>> {
  const rows = await mastersService.getStockItems(ctx.client, ctx.companyId, [...new Set(ids)]);
  return new Map(rows.map((i) => [i.id, i.unit ? `${i.name} (${i.unit})` : i.name]));
}

/** Only when used, so a company without batches never sees an empty column. */
const lotsColumn = (lines: StockDoc['lines']) => (lines.some((l) => l.lots.length > 0) ? [{ key: 'lots', labelKey: 'review.common.column.lots', kind: 'text' as const }] : []);

const ref = (n: Named | null) => ({ value: n?.id ?? null, display: n?.name ?? null });

function transferSnapshot(header: docRepo.HeaderRow, doc: TransferDoc, godowns: Map<string, string>, items: Map<string, string>): ReviewSnapshot {
  const L = 'review.stock_transfer';
  const g = (id: string) => ({ id, name: godowns.get(id) ?? '' });
  return {
    schemaVersion: 1,
    fields: [
      { key: 'number', labelKey: `${L}.field.number`, kind: 'text', value: header.number, display: null },
      { key: 'date', labelKey: `${L}.field.date`, kind: 'date', value: doc.date, display: null },
      { key: 'fromGodown', labelKey: `${L}.field.fromGodown`, kind: 'ref', ...ref(g(doc.fromGodownId)) },
      { key: 'toGodown', labelKey: `${L}.field.toGodown`, kind: 'ref', ...ref(g(doc.toGodownId)) },
      { key: 'narration', labelKey: `${L}.field.narration`, kind: 'text', value: doc.narration, display: null },
    ],
    tables: [
      {
        key: 'lines',
        labelKey: `${L}.table.lines`,
        columns: [
          { key: 'item', labelKey: `${L}.column.item`, kind: 'ref' },
          { key: 'quantity', labelKey: `${L}.column.quantity`, kind: 'number' },
          ...lotsColumn(doc.lines),
          { key: 'narration', labelKey: `${L}.column.narration`, kind: 'text' },
        ],
        rows: doc.lines.map((l, i) => ({
          key: `l${i + 1}`,
          cells: {
            item: { value: l.itemId, display: items.get(l.itemId) ?? null },
            quantity: { value: l.quantity, display: null },
            ...(l.lots.length > 0 ? { lots: { value: lotsLabel(l.lots), display: null } } : {}),
            narration: { value: l.narration, display: null },
          },
        })),
      },
    ],
    totals: [],
  };
}

function adjustmentSnapshot(header: docRepo.HeaderRow, doc: AdjustmentDoc, godowns: Map<string, string>, items: Map<string, string>): ReviewSnapshot {
  const L = 'review.stock_adjustment';
  return {
    schemaVersion: 1,
    fields: [
      { key: 'number', labelKey: `${L}.field.number`, kind: 'text', value: header.number, display: null },
      { key: 'date', labelKey: `${L}.field.date`, kind: 'date', value: doc.date, display: null },
      { key: 'narration', labelKey: `${L}.field.narration`, kind: 'text', value: doc.narration, display: null },
    ],
    tables: [
      {
        key: 'lines',
        labelKey: `${L}.table.lines`,
        columns: [
          { key: 'item', labelKey: `${L}.column.item`, kind: 'ref' },
          { key: 'godown', labelKey: `${L}.column.godown`, kind: 'ref' },
          { key: 'direction', labelKey: `${L}.column.direction`, kind: 'enum' },
          { key: 'quantity', labelKey: `${L}.column.quantity`, kind: 'number' },
          { key: 'reason', labelKey: `${L}.column.reason`, kind: 'enum' },
          ...lotsColumn(doc.lines),
          { key: 'narration', labelKey: `${L}.column.narration`, kind: 'text' },
        ],
        // No unit cost here (D2): the same snapshot reaches every viewer.
        rows: doc.lines.map((l, i) => ({
          key: `l${i + 1}`,
          cells: {
            item: { value: l.itemId, display: items.get(l.itemId) ?? null },
            godown: { value: l.godownId, display: godowns.get(l.godownId) ?? null },
            direction: { value: l.direction, display: null },
            quantity: { value: l.quantity, display: null },
            reason: { value: l.reason, display: null },
            ...(l.lots.length > 0 ? { lots: { value: lotsLabel(l.lots), display: null } } : {}),
            narration: { value: l.narration, display: null },
          },
        })),
      },
    ],
    totals: [],
  };
}

function makeAdapter(type: InventoryDocType): ReviewAdapter {
  const loadDocFor = async (ctx: ReviewCtx, id: string, lock: boolean): Promise<{ header: docRepo.HeaderRow; doc: StockDoc }> => {
    const header = await loadHeader(ctx, type, id, lock);
    return { header, doc: await loadDoc(inventoryCtx(ctx), header) };
  };

  return {
    type,
    module: 'inventory',
    numbering: 'on_approve',

    async load(ctx, documentId, opts) {
      const { header, doc } = await loadDocFor(ctx, documentId, opts.lock);
      const godowns = await godownNames(
        ctx,
        doc.type === 'stock_transfer' ? [doc.fromGodownId, doc.toGodownId] : doc.lines.map((l) => l.godownId),
      );
      const items = await itemLabels(ctx, doc.lines.map((l) => l.itemId));
      const snapshot =
        doc.type === 'stock_transfer' ? transferSnapshot(header, doc, godowns, items) : adjustmentSnapshot(header, doc, godowns, items);
      const narration = doc.narration?.slice(0, 200) ?? null;
      return {
        status: header.status === 'draft' ? 'editable' : 'final',
        version: header.version,
        authorId: header.createdBy,
        snapshot,
        summary: {
          description: narration && narration.length > 0 ? narration : null,
          // Data, not a translated label (D3).
          counterpartyName:
            doc.type === 'stock_transfer' ? `${godowns.get(doc.fromGodownId) ?? ''} → ${godowns.get(doc.toGodownId) ?? ''}`.slice(0, 200) : null,
          documentDate: doc.date,
          // No money in review_items for these types, so the queue never shows a stock value (D3).
          amount: '0.00',
          documentNumber: header.number,
        },
      };
    },

    async validate(ctx, documentId) {
      const { doc } = await loadDocFor(ctx, documentId, false);
      try {
        const { warnings, lotError } = await validateDocument(inventoryCtx(ctx), doc, documentId);
        if (lotError) throw lotError;
        return { blocking: [], warnings: warnings.map((w) => ({ code: w.code, params: w.params })) };
      } catch (err) {
        if (!(err instanceof AppError)) throw err;
        return { blocking: [{ reason: err.reason, ...(err.params ? { params: err.params } : {}) }], warnings: [] };
      }
    },

    async toVoucher() {
      // Nothing in M14 posts an accounting entry (T-1206 is blocked).
      return null;
    },

    async onApproved(ctx, documentId, opts) {
      const header = await loadHeader(ctx, type, documentId, true);
      await postDocument(inventoryCtx(ctx), type, documentId, { expectedVersion: header.version, approvedBy: opts.approvedBy });
      const posted = await loadHeader(ctx, type, documentId, false);
      return posted.number ? { documentNumber: posted.number } : {};
    },

    async onDiscarded(ctx, documentId) {
      const header = await loadHeader(ctx, type, documentId, true);
      await discardDocument(inventoryCtx(ctx), type, documentId, header.version);
      return 'discarded';
    },
  };
}

export const stockTransferAdapter = makeAdapter('stock_transfer');
export const stockAdjustmentAdapter = makeAdapter('stock_adjustment');

registerReviewAdapter(stockTransferAdapter);
registerReviewAdapter(stockAdjustmentAdapter);
