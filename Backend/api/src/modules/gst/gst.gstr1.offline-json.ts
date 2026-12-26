import type { Gstr1AdvanceRow, Gstr1DocRow, Gstr1Item } from '@books/shared';
import { Decimal } from 'decimal.js';

import type { Gstr1Working } from './gst.gstr1.compute.js';

/**
 * T-1903 D2 - the ONE place the GST offline tool's GSTR-1 JSON shape lives. The format changes with GSTN releases: a
 * field-name change is made here and nowhere else; the version string and the HSN split date are data (Q-GST-18 A).
 *
 * Money never becomes a JS number: a value is wrapped as a `Num` holding its exact decimal text and `stringifyOffline`
 * writes that text as a JSON number token (2 dp for money, 3 dp for quantity).
 */

class Num {
  constructor(readonly text: string) {}
}
const money = (v: string): Num => new Num(new Decimal(v).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2));
const qty = (v: string): Num => new Num(new Decimal(v).toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toFixed(3));
const rate = (v: string): Num => new Num(new Decimal(v).toString());

type Json = Num | string | number | boolean | Json[] | { [key: string]: Json | undefined };

/** JSON text with `Num` values written verbatim and `undefined` members dropped. Key order is insertion order. */
export function stringifyOffline(value: Json): string {
  if (value instanceof Num) return value.text;
  if (Array.isArray(value)) return `[${value.map(stringifyOffline).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const parts: string[] = [];
    for (const [k, v] of Object.entries(value)) if (v !== undefined) parts.push(`${JSON.stringify(k)}:${stringifyOffline(v)}`);
    return `{${parts.join(',')}}`;
  }
  return JSON.stringify(value);
}

/** `2026-09-05` -> `05-09-2026`. */
export const offlineDate = (iso: string): string => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;

export interface OfflineJsonOptions {
  gstin: string;
  schemaVersion: string;
  /** True when the HSN summary is the B2B / B2C split (rule `hsn_b2b_b2c_split_from`). */
  hsnSplit: boolean;
}

const taxItem = (i: Gstr1Item, n: number): Json => ({
  num: n,
  itm_det: { rt: rate(i.rate), txval: money(i.taxable), iamt: money(i.igst), camt: money(i.cgst), samt: money(i.sgst), csamt: money(i.cess) },
});
const interItem = (i: Gstr1Item, n: number): Json => ({
  num: n,
  itm_det: { rt: rate(i.rate), txval: money(i.taxable), iamt: money(i.igst), csamt: money(i.cess) },
});
const exportItem = (i: Gstr1Item): Json => ({ rt: rate(i.rate), txval: money(i.taxable), iamt: money(i.igst), csamt: money(i.cess) });

function groupBy<T>(rows: T[], key: (r: T) => string): [string, T[]][] {
  const map = new Map<string, T[]>();
  for (const r of rows) map.set(key(r), [...(map.get(key(r)) ?? []), r]);
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
}

/** Offline-tool document-type codes for table 13: 1 = invoices for outward supply, 5 = credit note. */
const DOC_NUM = { invoice: 1, credit_note: 5 } as const;

export function toOfflineJson(working: Gstr1Working, options: OfflineJsonOptions): string {
  const { rows } = working;
  const out: Record<string, Json | undefined> = {
    gstin: options.gstin,
    fp: working.range.fp,
    version: options.schemaVersion,
    hash: 'hash',
  };

  if (rows.b2b.length > 0) {
    out.b2b = groupBy(rows.b2b, (r) => r.counterpartyGstin ?? '').map(([ctin, docs]) => ({
      ctin,
      inv: docs.map((d) => ({
        inum: d.number,
        idt: offlineDate(d.date),
        val: money(d.invoiceValue),
        pos: d.placeOfSupply,
        rchrg: 'N',
        inv_typ: d.subType ?? 'R',
        itms: d.items.map((i, n) => taxItem(i, n + 1)),
      })),
    }));
  }

  if (rows.b2cl.length > 0) {
    out.b2cl = groupBy(rows.b2cl, (r) => r.placeOfSupply).map(([pos, docs]) => ({
      pos,
      inv: docs.map((d) => ({ inum: d.number, idt: offlineDate(d.date), val: money(d.invoiceValue), itms: d.items.map((i, n) => interItem(i, n + 1)) })),
    }));
  }

  if (rows.b2cs.length > 0) {
    out.b2cs = rows.b2cs.map((r) => ({
      sply_ty: r.supplyType,
      rt: rate(r.rate),
      typ: 'OE',
      pos: r.placeOfSupply,
      txval: money(r.taxable),
      iamt: money(r.igst),
      camt: money(r.cgst),
      samt: money(r.sgst),
      csamt: money(r.cess),
    }));
  }

  if (rows.cdnr.length > 0) {
    // The original invoice is carried as inum / idt so the portal can tie the note to its invoice (Table 9B).
    out.cdnr = groupBy(rows.cdnr, (r) => r.counterpartyGstin ?? '').map(([ctin, docs]) => ({
      ctin,
      nt: docs.map((d: Gstr1DocRow) => ({
        ntty: 'C',
        nt_num: d.number,
        nt_dt: offlineDate(d.date),
        val: money(d.invoiceValue),
        pos: d.placeOfSupply,
        rchrg: 'N',
        inv_typ: 'R',
        inum: d.original?.number,
        idt: d.original ? offlineDate(d.original.date) : undefined,
        itms: d.items.map((i, n) => taxItem(i, n + 1)),
      })),
    }));
  }

  if (rows.cdnur.length > 0) {
    out.cdnur = rows.cdnur.map((d) => ({
      typ: d.subType ?? 'B2CL',
      ntty: 'C',
      nt_num: d.number,
      nt_dt: offlineDate(d.date),
      val: money(d.invoiceValue),
      pos: d.subType === 'B2CL' ? d.placeOfSupply : undefined,
      inum: d.original?.number,
      idt: d.original ? offlineDate(d.original.date) : undefined,
      itms: d.items.map((i, n) => interItem(i, n + 1)),
    }));
  }

  if (rows.exp.length > 0) {
    out.exp = groupBy(rows.exp, (r) => r.subType ?? 'WPAY').map(([exp_typ, docs]) => ({
      exp_typ,
      inv: docs.map((d) => ({ inum: d.number, idt: offlineDate(d.date), val: money(d.invoiceValue), itms: d.items.map(exportItem) })),
    }));
  }

  if (rows.nil.length > 0) {
    out.nil = { inv: rows.nil.map((r) => ({ sply_ty: r.supplyType, nil_amt: money(r.nilRated), expt_amt: money(r.exempt), ngsup_amt: money(r.nonGst) })) };
  }

  // Table 11A and 11B. `ad_amt` leaves the tax out; a state's own supply carries the two halves, any other the whole.
  const advanceItem = (r: Gstr1AdvanceRow): Json => ({
    rt: rate(r.rate),
    ad_amt: money(r.taxable),
    ...(r.supplyType === 'INTER' ? { iamt: money(r.igst) } : { camt: money(r.cgst), samt: money(r.sgst) }),
    csamt: money(r.cess),
  });
  const advanceTable = (list: Gstr1AdvanceRow[]): Json => groupBy(list, (r) => `${r.placeOfSupply}|${r.supplyType}`).map(([, of]) => ({ pos: of[0]!.placeOfSupply, sply_ty: of[0]!.supplyType, itms: of.map(advanceItem) }));
  if (rows.at.length > 0) out.at = advanceTable(rows.at);
  if (rows.atadj.length > 0) out.txpd = advanceTable(rows.atadj);

  if (rows.hsn.length > 0) {
    const hsnRow = (r: Gstr1Working['rows']['hsn'][number], n: number): Json => ({
      num: n,
      hsn_sc: r.hsn,
      desc: r.description,
      uqc: r.uqc,
      qty: qty(r.quantity),
      val: money(r.totalValue),
      rt: rate(r.rate),
      txval: money(r.taxable),
      iamt: money(r.igst),
      camt: money(r.cgst),
      samt: money(r.sgst),
      csamt: money(r.cess),
    });
    if (options.hsnSplit) {
      const b2b = rows.hsn.filter((r) => r.split === 'b2b');
      const b2c = rows.hsn.filter((r) => r.split !== 'b2b');
      out.hsn = { hsn_b2b: b2b.length > 0 ? b2b.map((r, n) => hsnRow(r, n + 1)) : undefined, hsn_b2c: b2c.length > 0 ? b2c.map((r, n) => hsnRow(r, n + 1)) : undefined };
    } else {
      out.hsn = { data: rows.hsn.map((r, n) => hsnRow(r, n + 1)) };
    }
  }

  // Table 14(a). A shop without its GSTIN has no place here; the readiness check says so.
  const shops = rows.eco.filter((r) => r.shopGstin !== null);
  if (shops.length > 0) {
    out.supeco = {
      clttx: shops.map((r) => ({ etin: r.shopGstin!, suppval: money(r.taxable), igst: money(r.igst), cgst: money(r.cgst), sgst: money(r.sgst), cess: money(r.cess), flag: 'N' })),
    };
  }

  if (rows.docs.length > 0) {
    const byType = groupBy(rows.docs, (r) => r.docType);
    out.doc_issue = {
      doc_det: byType
        .map(([docType, list]) => ({
          doc_num: DOC_NUM[docType as keyof typeof DOC_NUM],
          docs: list.map((r, n) => ({ num: n + 1, from: r.from, to: r.to, totnum: r.total, cancel: r.cancelled, net_issue: r.netIssued })),
        }))
        .sort((a, b) => a.doc_num - b.doc_num),
    };
  }

  return stringifyOffline(out as Json);
}
