import { freeShare, type PurchaseConversionBody, type PurchaseConversionCandidatesQuery, type PurchaseConversionCandidatesView, type PurchaseIssue, type PurchaseLineBody } from '@books/shared';
import { Decimal } from 'decimal.js';

import { BILL_SPEC } from './purchase.bills.service.js';
import * as repo from './purchase.documents.repository.js';
import * as core from './purchase.documents.service.js';
import { ALLOWED_TARGETS, lockSourceDocuments, remainingForSourceLines } from './purchase.links.js';
import * as ordersRepo from './purchase.orders.repository.js';
import { assertFeature } from './purchase.orders.service.js';
import type { PurchaseCtx } from './purchase.types.js';
import { AppError } from '../../common/errors.js';

/**
 * T-1404 D6 and D7: purchase order to bill conversion. A conversion creates a bill DRAFT through
 * the core `createDraft` (one creation path: the same resolving, snapshots and GST computation as a
 * typed bill), with `sourceLineId` set on every line. The remaining-quantity rule is the core's: a
 * quantity above what is left is a warning on the draft and blocks at submit and post (T-1402 D9).
 * The one pair in v1 is purchase order to bill (Q-PUR-09).
 */

const ZERO = new Decimal(0);

type LineInputOf = PurchaseConversionBody['sources'][number];

/** Same supplier, issued, not closed (D6). The error names the offending document. */
function assertConvertible(header: repo.HeaderRow, supplierId: string): void {
  const invalid = header.docType !== 'purchase_order' || !ALLOWED_TARGETS[header.docType].includes('purchase_bill') || header.status !== 'issued' || header.supplierId !== supplierId || header.closedAt !== null;
  if (invalid) throw new AppError('PURCHASE_CONVERSION_SOURCE_INVALID', { documentId: header.id });
}

export async function convert(ctx: PurchaseCtx, body: PurchaseConversionBody): Promise<{ id: string; warnings: PurchaseIssue[] }> {
  await assertFeature(ctx);

  // Lock the sources in ascending id order (the same order the posting paths use), then read them.
  const requestedIds = body.sources.map((s) => s.documentId);
  if (new Set(requestedIds).size !== requestedIds.length) throw new AppError('PURCHASE_CONVERSION_SOURCE_INVALID', { documentId: requestedIds[0] ?? '' });
  await lockSourceDocuments(ctx.client, ctx.companyId, requestedIds);
  const found = new Map((await repo.findHeaders(ctx.client, ctx.companyId, requestedIds)).map((h) => [h.id, h]));
  const sources: Array<{ request: LineInputOf; header: repo.HeaderRow }> = body.sources.map((s) => {
    const header = found.get(s.documentId);
    if (!header) throw new AppError('PURCHASE_CONVERSION_SOURCE_INVALID', { documentId: s.documentId });
    return { request: s, header };
  });

  const first = sources[0]!.header;
  for (const { header } of sources) assertConvertible(header, first.supplierId);
  // Q-PUR-17 A: one bill may cover several orders of the same supplier and place of supply.
  const other = sources.find((s) => s.header.placeOfSupply !== first.placeOfSupply);
  if (other) throw new AppError('PURCHASE_CONVERSION_SOURCE_INVALID', { documentId: other.header.id });

  // Lines: the requested ones, or every line with something left, at the remaining quantity.
  const sourceLines = new Map<string, repo.LineRow[]>();
  for (const { header } of sources) sourceLines.set(header.id, await repo.listLines(ctx.client, ctx.companyId, header.id));
  const remaining = await remainingForSourceLines(ctx.client, ctx.companyId, [...sourceLines.values()].flat().map((l) => l.id));

  const lines: PurchaseLineBody[] = [];
  for (const { request, header } of sources) {
    const own = sourceLines.get(header.id)!;
    const picks: Array<{ line: repo.LineRow; quantity: Decimal }> = [];
    const freeFor = (line: repo.LineRow, quantity: Decimal): string => {
      const left = remaining.get(line.id);
      return freeShare({ quantity: line.quantity ?? '1', freeQuantity: line.freeQuantity }, quantity, { quantity: left?.quantity ?? 0, free: left?.free ?? 0 });
    };
    if (request.lines) {
      request.lines.forEach((r, i) => {
        const line = own.find((l) => l.id === r.lineId);
        if (!line || line.quantity === null) throw new AppError('PURCHASE_CONVERSION_LINE_MISMATCH', { lineNo: lines.length + i + 1 });
        picks.push({ line, quantity: new Decimal(r.quantity) });
      });
    } else {
      for (const line of own) {
        const left = remaining.get(line.id)?.quantity;
        if (line.quantity !== null && left && left.gt(ZERO)) picks.push({ line, quantity: left });
      }
    }
    for (const { line, quantity } of picks) lines.push(lineFor(line, quantity, freeFor(line, quantity)));
  }
  if (lines.length === 0) throw new AppError('PURCHASE_CONVERSION_SOURCE_INVALID', { documentId: first.id });

  const today = await repo.today(ctx.client);
  const created = await core.createDraft(ctx, BILL_SPEC, {
    date: today,
    supplierId: first.supplierId,
    placeOfSupply: first.placeOfSupply,
    pricesIncludeTax: first.pricesIncludeTax,
    supplierReference: first.supplierReference,
    notes: first.notes,
    supplierBillNumber: null,
    lines,
  });
  return { id: created.id, warnings: [] };
}

/** One bill line from an order line: the order's rate, discount, tax rate, RCM and ITC flags at the given quantity. */
function lineFor(line: repo.LineRow, quantity: Decimal, freeQuantity: string): PurchaseLineBody {
  let discount: PurchaseLineBody['discount'] = null;
  if (line.discountKind && line.discountValue !== null) {
    // An amount discount belongs to the whole order quantity: take its share for a part quantity.
    const value =
      line.discountKind === 'amount' && line.quantity !== null && new Decimal(line.quantity).gt(ZERO) && !quantity.eq(line.quantity)
        ? new Decimal(line.discountValue).times(quantity).div(line.quantity).toDecimalPlaces(4)
        : new Decimal(line.discountValue);
    discount = { kind: line.discountKind, value: value.toFixed(4) };
  }
  return {
    itemId: line.itemId,
    description: line.description,
    hsnCode: line.hsnCode,
    quantity: quantity.toFixed(4),
    unit: line.unit,
    freeQuantity,
    rate: line.rate ?? '0',
    discount,
    taxRateId: line.taxRateId,
    reverseCharge: line.reverseCharge,
    itcEligibility: line.itcEligibility,
    // The core drops a godown on a line taken from a source (T-1402 D9); the bill takes the header's.
    ...(line.godownId ? { godownId: line.godownId } : {}),
    sourceLineId: line.id,
  };
}

/** D7: the issued, open orders of the supplier, with the remaining quantity per line. */
export async function candidates(ctx: PurchaseCtx, query: PurchaseConversionCandidatesQuery): Promise<PurchaseConversionCandidatesView> {
  return { sources: await ordersRepo.listCandidates(ctx.client, ctx.companyId, query.supplierId) };
}
