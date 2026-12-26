import {
  CONVERSION_PAIRS,
  type ConversionBody,
  type ConversionCandidatesQuery,
  type ConversionCandidatesView,
  type ConversionTargetType,
  type SalesDocType,
  type SalesIssue,
  type SalesLineInput,
  freeShare,
  stockQuantityOf,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import * as repo from './sales.documents.repository.js';
import * as core from './sales.documents.service.js';
import { INVOICE_SPEC } from './sales.invoices.service.js';
import { ALLOWED_TARGETS, lockSourceDocuments, remainingForSourceLines } from './sales.links.js';
import * as ordersRepo from './sales.orders.repository.js';
import { assertFeature, CHALLAN_SPEC, PROFORMA_SPEC, SALES_ORDER_SPEC } from './sales.orders.service.js';
import type { SalesCtx, SalesTypeSpec } from './sales.types.js';
import { AppError } from '../../common/errors.js';
import { carryLots } from '../inventory/inventory.service.js';

/**
 * T-1304 D8 and D9: conversions. A conversion creates a DRAFT of the target type through the core
 * `createDraft` (one creation path: the same resolving, snapshots and GST computation as a typed
 * document), with `sourceLineId` set on every line. The remaining-quantity rule is the core's: a
 * quantity above what is left is a warning on the draft and blocks at submit, post or issue.
 */

const TARGET_SPEC: Readonly<Record<ConversionTargetType, SalesTypeSpec>> = {
  proforma_invoice: PROFORMA_SPEC,
  sales_order: SALES_ORDER_SPEC,
  delivery_challan: CHALLAN_SPEC,
  sales_invoice: INVOICE_SPEC,
};

const ZERO = new Decimal(0);

/** Same-customer, issued, not closed or declined (D8). The error names the offending document. */
function assertConvertible(header: repo.HeaderRow, customerId: string): void {
  const invalid =
    header.status !== 'issued' || header.customerId !== customerId || header.closedAt !== null || header.quotationOutcome === 'declined';
  if (invalid) throw new AppError('SALES_CONVERSION_SOURCE_INVALID', { documentId: header.id });
}

export async function convert(ctx: SalesCtx, body: ConversionBody): Promise<{ id: string; targetType: ConversionTargetType; warnings: SalesIssue[] }> {
  const targetType = body.targetType;
  const targetSpec = TARGET_SPEC[targetType];
  await assertFeature(ctx, targetSpec);

  // Lock the sources in ascending id order (the same order the posting paths use), then read them.
  const requestedIds = body.sources.map((s) => s.documentId);
  if (new Set(requestedIds).size !== requestedIds.length) throw new AppError('SALES_CONVERSION_SOURCE_INVALID', { documentId: requestedIds[0] ?? '' });
  await lockSourceDocuments(ctx.client, ctx.companyId, requestedIds);
  const found = new Map((await repo.findHeaders(ctx.client, ctx.companyId, requestedIds)).map((h) => [h.id, h]));
  const sources = body.sources.map((s) => {
    const header = found.get(s.documentId);
    if (!header) throw new AppError('SALES_CONVERSION_SOURCE_INVALID', { documentId: s.documentId });
    return { request: s, header };
  });

  // The pair first (D8), so a quotation into a challan is a target error whatever its state.
  for (const { header } of sources) {
    if (!(CONVERSION_PAIRS[targetType] as readonly SalesDocType[]).includes(header.docType) || !ALLOWED_TARGETS[header.docType].includes(targetType)) {
      throw new AppError('SALES_CONVERSION_TARGET_INVALID', { from: header.docType, to: targetType });
    }
  }
  const first = sources[0]!.header;
  for (const { header } of sources) assertConvertible(header, first.customerId);
  if (sources.length > 1) {
    // Several sources: challans into one invoice with the same place of supply (Q-SAL-22 A).
    const challansOnly = targetType === 'sales_invoice' && sources.every((s) => s.header.docType === 'delivery_challan');
    const samePlace = sources.every((s) => s.header.placeOfSupply === first.placeOfSupply);
    if (!challansOnly || !samePlace) throw new AppError('SALES_CONVERSION_SOURCE_INVALID', { documentId: sources.find((s) => s.header.id !== first.id)!.header.id });
  }

  const warnings: SalesIssue[] = [];
  const today = await repo.today(ctx.client);
  for (const { header } of sources) {
    if (header.docType === 'quotation' && header.validUntil !== null && header.validUntil < today) {
      warnings.push({ code: 'SALES_QUOTATION_EXPIRED', params: { validUntil: header.validUntil } });
    }
  }

  // Lines: the requested ones, or every line with something left, at the remaining quantity.
  const sourceLines = new Map<string, repo.LineRow[]>();
  for (const { header } of sources) sourceLines.set(header.id, await repo.listLines(ctx.client, ctx.companyId, header.id));
  const remaining = await remainingForSourceLines(ctx.client, ctx.companyId, [...sourceLines.values()].flat().map((l) => l.id));

  const lines: SalesLineInput[] = [];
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
        if (!line || line.quantity === null) throw new AppError('SALES_CONVERSION_LINE_MISMATCH', { lineNo: i + 1 });
        picks.push({ line, quantity: new Decimal(r.quantity) });
      });
    } else {
      for (const line of own) {
        const left = remaining.get(line.id)?.quantity;
        if (line.quantity !== null && left && left.gt(ZERO)) picks.push({ line, quantity: left });
      }
    }
    for (const { line, quantity } of picks) lines.push(lineFor(line, quantity, freeFor(line, quantity), targetType));
  }
  if (lines.length === 0) throw new AppError('SALES_CONVERSION_SOURCE_INVALID', { documentId: first.id });

  const created = await core.createDraft(ctx, targetSpec, {
    date: today,
    customerId: first.customerId,
    placeOfSupply: first.placeOfSupply,
    shipTo: first.shipToName || first.shipToAddress || first.shipToStateCode ? { name: first.shipToName, address: first.shipToAddress, stateCode: first.shipToStateCode } : null,
    pricesIncludeTax: first.pricesIncludeTax,
    customerReference: first.customerReference,
    customerReferenceDate: first.customerReferenceDate,
    notes: first.notes,
    terms: first.terms,
    agentId: first.agentId,
    agentCommissionPercent: first.agentCommissionPercent,
    lines,
  });

  // Converting an open quotation accepts it (D6).
  for (const { header } of sources) {
    if (header.docType === 'quotation' && header.quotationOutcome === 'open') {
      await ordersRepo.setOutcome(ctx.client, ctx.companyId, header.id, 'accepted', ctx.actor.userId);
      await core.audit(ctx, 'outcome_set', header, sourceLines.get(header.id)!.length, { outcome: 'accepted', previousOutcome: 'open' });
    }
  }
  return { id: created.id, targetType, warnings };
}

/** One target line from a source line: the source's rate, discount and tax rate at the given quantity. */
function lineFor(line: repo.LineRow, quantity: Decimal, freeQuantity: string, targetType: ConversionTargetType): SalesLineInput {
  let discount: SalesLineInput['discount'] = null;
  if (line.discountKind && line.discountValue !== null) {
    // An amount discount belongs to the whole source quantity: take its share for a part quantity.
    const value =
      line.discountKind === 'amount' && line.quantity !== null && new Decimal(line.quantity).gt(ZERO) && !quantity.eq(line.quantity)
        ? new Decimal(line.discountValue).times(quantity).div(line.quantity).toDecimalPlaces(4)
        : new Decimal(line.discountValue);
    discount = { kind: line.discountKind, value: value.toFixed(4) };
  }
  const lots = carryLots(line.lots, stockQuantityOf({ quantity: quantity.toFixed(4), freeQuantity, unitFactor: line.unitFactor }));
  return {
    itemId: line.itemId,
    ...(lots.length > 0 ? { lots } : {}),
    description: line.description,
    hsnCode: line.hsnCode,
    quantity: quantity.toFixed(4),
    unit: line.unit,
    freeQuantity,
    rate: line.rate ?? '0',
    discount,
    taxRateId: line.taxRateId,
    ...(targetType === 'delivery_challan' && line.godownId ? { godownId: line.godownId } : {}),
    sourceLineId: line.id,
  };
}

/** D9: the issued sources convertible into `targetType` for the customer, with the remaining quantity per line. */
export async function candidates(ctx: SalesCtx, query: ConversionCandidatesQuery): Promise<ConversionCandidatesView> {
  const types = CONVERSION_PAIRS[query.targetType];
  const rows = await ordersRepo.listCandidates(ctx.client, ctx.companyId, query.customerId, types);
  return { sources: rows };
}
