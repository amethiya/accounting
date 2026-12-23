import { Decimal } from 'decimal.js';

import * as repo from './online-sales.repository.js';
import { seriesOf } from '../../common/number-series.js';
import * as mastersService from '../masters/masters.service.js';
import type { OutwardDocument, OutwardLine } from '../sales/sales.gst.service.js';

/**
 * K15 - the gst module's read-only window onto what was sold through online shops, in the same shape as the app's own
 * invoices, plus the shop that collected tax at source. The tax is the shop's; nothing is worked out again here.
 */
export interface ShopRef {
  id: string;
  name: string;
  gstin: string | null;
}
export type ShopOutwardDocument = OutwardDocument & { shop: ShopRef };

export async function listOutwardDocuments(ctx: repo.Db, range: { from: string; to: string }): Promise<ShopOutwardDocument[]> {
  const headers = await repo.listOutward(ctx, range.from, range.to);
  if (headers.length === 0) return [];
  const lines = await repo.listOutwardLines(ctx, range.from, range.to);
  // A 0% line is sorted into nil-rated, exempt or non-GST by the company's own 0% rate.
  const rates = new Map((await mastersService.listActiveTaxRates(ctx.client, ctx.companyId)).filter((r) => new Decimal(r.cessRate).isZero()).map((r) => [new Decimal(r.rate).toString(), r.id]));

  const byDoc = new Map<string, OutwardLine[]>();
  for (const l of lines) {
    const list = byDoc.get(l.documentId) ?? [];
    const taxable = new Decimal(l.taxable);
    list.push({
      lineNo: l.lineNo,
      itemId: '',
      itemName: l.itemName,
      itemType: l.hsn?.startsWith('99') ? 'service' : 'goods',
      hsnCode: l.hsn,
      unit: 'NOS',
      quantity: l.quantity,
      taxableAmount: l.taxable,
      taxRateId: rates.get(new Decimal(l.taxRate).toString()) ?? '',
      taxRate: l.taxRate,
      cessRate: taxable.isZero() ? '0' : new Decimal(l.cess).div(taxable).times(100).toDecimalPlaces(4).toString(),
      cgst: l.cgst,
      sgst: l.sgst,
      igst: l.igst,
      cess: l.cess,
    });
    byDoc.set(l.documentId, list);
  }

  // Each shop numbers its own documents; the running number is worked out over all of the period's.
  const series = new Map<string, ReturnType<typeof seriesOf>>();
  const seriesKeyOf = (h: repo.OutwardRow): string => `${h.shopId}|${h.docType}`;
  for (const key of new Set(headers.map(seriesKeyOf))) {
    const mine = headers.filter((h) => seriesKeyOf(h) === key);
    series.set(key, seriesOf(mine.flatMap((h) => (h.number === null ? [] : [h.number])), `shop.${mine[0]!.shopName.toLowerCase()}`));
  }

  return headers.map((h) => {
    const place = h.number === null ? undefined : series.get(seriesKeyOf(h))?.get(h.number);
    return {
      id: h.id,
      docType: h.docType === 'invoice' ? 'sales_invoice' : 'credit_note',
      status: h.status === 'posted' ? 'posted' : 'voided',
      number: h.number,
      seriesKey: place?.key ?? null,
      seriesSeq: place ? String(place.seq) : null,
      date: h.date,
      customerGstin: h.buyerGstin,
      customerName: h.buyerName ?? h.shopName,
      customerStateCode: h.placeOfSupply,
      placeOfSupply: h.placeOfSupply,
      supplierStateCode: h.supplierStateCode,
      taxRegime: h.taxRegime,
      grandTotal: h.total,
      creditNoteKind: h.docType === 'credit_note' ? 'return' : null,
      original:
        h.docType === 'credit_note' && h.originalNumber !== null && h.originalDate !== null
          ? {
              number: h.originalNumber,
              date: h.originalDate,
              grandTotal: h.origTotal ?? h.total,
              customerGstin: h.origGstin ?? h.buyerGstin,
              placeOfSupply: h.origPlace ?? h.placeOfSupply,
              taxRegime: h.origRegime ?? h.taxRegime,
            }
          : null,
      lines: byDoc.get(h.id) ?? [],
      shop: { id: h.shopId, name: h.shopName, gstin: h.shopGstin },
    };
  });
}
