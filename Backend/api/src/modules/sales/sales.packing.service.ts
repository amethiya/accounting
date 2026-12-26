import { hasPackingList, overlappingBox, packedByLine, packingTotalsOf, type PackingListView, type PutPackingListBody } from '@books/shared';
import { Decimal } from 'decimal.js';

import * as documents from './sales.documents.repository.js';
import * as repo from './sales.packing.repository.js';
import type { SalesCtx } from './sales.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';

/**
 * Packing lists: which goods of a proforma, an invoice or a challan are in which box. It is written once the document
 * is issued or posted, because until then its lines can still change. It moves no stock and posts nothing.
 */
const PACKABLE = ['issued', 'posted'];

/** Free goods go into the boxes too. */
const toPack = (l: documents.LineRow): Decimal => new Decimal(l.quantity!).plus(l.freeQuantity);

async function load(ctx: SalesCtx, documentId: string, lock: boolean) {
  const header = await documents.findHeader(ctx.client, ctx.companyId, documentId, lock);
  if (!header || !hasPackingList(header.docType)) throw new AppError('SALES_DOCUMENT_NOT_FOUND');
  const goods = (await documents.listLines(ctx.client, ctx.companyId, documentId)).filter((l) => l.itemType === 'goods' && l.quantity !== null);
  return { header, goods };
}

export async function get(ctx: SalesCtx, documentId: string): Promise<PackingListView> {
  const { header, goods } = await load(ctx, documentId, false);
  const list = await repo.findList(ctx.client, ctx.companyId, documentId);
  const boxes = list ? await repo.listBoxes(ctx.client, ctx.companyId, list.id) : [];
  const packed = packedByLine(boxes);
  return {
    document: { id: header.id, docType: header.docType, status: header.status, number: header.number, date: header.date, customerName: header.customerName },
    version: list?.version ?? 0,
    notes: list?.notes ?? null,
    lines: goods.map((l) => {
      const quantity = toPack(l);
      const done = packed.get(l.id) ?? new Decimal(0);
      return { lineId: l.id, lineNo: l.lineNo, itemName: l.itemName, description: l.description, unit: l.unit, quantity: quantity.toString(), packed: done.toString(), remaining: quantity.minus(done).toString() };
    }),
    boxes,
    totals: packingTotalsOf(boxes),
  };
}

export async function save(ctx: SalesCtx, documentId: string, body: PutPackingListBody): Promise<PackingListView> {
  // The document's row lock makes two people saving at once take turns; the second sees a changed version.
  const { header, goods } = await load(ctx, documentId, true);
  if (!PACKABLE.includes(header.status)) throw new AppError('SALES_PACKING_NOT_ALLOWED');
  const current = await repo.findList(ctx.client, ctx.companyId, documentId);
  if ((current?.version ?? 0) !== body.expectedVersion) throw new AppError('SALES_VERSION_CONFLICT', { expected: body.expectedVersion, current: current?.version ?? 0 });

  const twice = overlappingBox(body.boxes);
  if (twice !== null) throw new AppError('SALES_PACKING_BOX_OVERLAP', { box: twice });
  const lineIds = new Set(goods.map((l) => l.id));
  const stray = body.boxes.find((b) => b.items.some((i) => !lineIds.has(i.lineId)));
  if (stray) throw new AppError('SALES_PACKING_LINE_INVALID', { box: stray.boxFrom });
  const packed = packedByLine(body.boxes);
  for (const l of goods) {
    const done = packed.get(l.id);
    if (done?.gt(toPack(l))) throw new AppError('SALES_PACKING_EXCEEDS_QUANTITY', { lineNo: l.lineNo, quantity: toPack(l).toString(), packed: done.toString() });
  }

  const listId = await repo.saveList(ctx.client, ctx.companyId, documentId, body.notes || null, ctx.actor.userId);
  await repo.replaceBoxes(ctx.client, ctx.companyId, listId, body.boxes);
  await recordOn(
    ctx.client,
    {
      action: AUDIT_ACTIONS.SALES_PACKING_LIST_SAVED,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'sales_document',
      entityId: documentId,
      summary: { docType: header.docType, number: header.number, boxes: packingTotalsOf(body.boxes).boxes },
    },
    { userId: ctx.actor.userId, ...(ctx.actor.ip ? { ip: ctx.actor.ip } : {}), ...(ctx.actor.requestId ? { requestId: ctx.actor.requestId } : {}) },
  );
  return get(ctx, documentId);
}
