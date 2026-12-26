import {
  GSTR1_SECTIONS,
  resolveUqc,
  type Gstr1AdvanceRow,
  type Gstr1B2csRow,
  type Gstr1DocRow,
  type Gstr1DocsRow,
  type Gstr1EcoRow,
  type Gstr1HsnRow,
  type Gstr1Item,
  type Gstr1NilRow,
  type Gstr1Section,
  type Gstr1SectionTotals,
  type GstPeriodRange,
  type GstRuleKey,
  type GstSupplyCategory,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import type { AdvanceForReturn } from '../gst-advances/gst-advances.service.js';
import type { ShopRef } from '../online-sales/online-sales.gst.service.js';
import type { OutwardDocument as SalesDocument, OutwardLine } from '../sales/sales.gst.service.js';

/**
 * T-1902 D2-D7, D9 - the pure GSTR-1 computation. No I/O: everything it needs is in `Gstr1Input`. Money is
 * `decimal.js`, strings out, 2 dp, half-up. Statutory numbers come from `ruleAsOf` (effective-dated data), never from
 * constants (HANDOFF section 9 rule 5).
 */

/** An invoice or credit note of the app's own, or one an online shop issued for the company. */
export type OutwardDocument = SalesDocument & { shop?: ShopRef };

export type OutwardKind = 'b2b' | 'b2cl' | 'b2cs' | 'exp';

export interface Gstr1Input {
  period: string;
  range: GstPeriodRange;
  documents: OutwardDocument[];
  /** Live advances dated up to the end of the period, with their uses up to then (T-6704). */
  advances: AdvanceForReturn[];
  /** Value of a statutory rule in force on a date. Throws when the rule is missing. */
  ruleAsOf: (key: GstRuleKey, asOf: string) => string;
  /** Stored 0 % classifications; a rate with no entry is treated as `nil_rated` (Q-GST-13 A). */
  classifications: ReadonlyMap<string, GstSupplyCategory>;
  unitMappings: ReadonlyMap<string, string>;
  uqcCodes: ReadonlySet<string>;
  hsnDescriptions: ReadonlyMap<string, string>;
}

export interface LateCreditNote {
  document: OutwardDocument;
  deadline: string;
}

export interface Gstr1Working {
  period: string;
  range: GstPeriodRange;
  rows: {
    b2b: Gstr1DocRow[];
    b2cl: Gstr1DocRow[];
    b2cs: Gstr1B2csRow[];
    cdnr: Gstr1DocRow[];
    cdnur: Gstr1DocRow[];
    exp: Gstr1DocRow[];
    nil: Gstr1NilRow[];
    at: Gstr1AdvanceRow[];
    atadj: Gstr1AdvanceRow[];
    hsn: Gstr1HsnRow[];
    docs: Gstr1DocsRow[];
    eco: Gstr1EcoRow[];
  };
  sections: Gstr1SectionTotals[];
  totals: { taxable: string; igst: string; cgst: string; sgst: string; cess: string };
  hsnSplit: boolean;
  lateCreditNotes: LateCreditNote[];
  /** Posted documents (not voided) whose snapshots fed the sections. */
  postedCount: number;
}

const ZERO = new Decimal(0);
const money = (d: Decimal): string => d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
const norm = (v: string): string => new Decimal(v).toString();

export const isZeroLine = (l: OutwardLine): boolean => new Decimal(l.taxRate).isZero() && new Decimal(l.cessRate).isZero();

// ---------------------------------------------------------------- classification

/** D2: which GSTR-1 section a (non-credit-note) invoice belongs to. POS 96 is an export; 97 follows the normal rules. */
export function classifyInvoice(
  h: { placeOfSupply: string; customerGstin: string | null; taxRegime: 'intra' | 'inter'; grandTotal: string },
  b2clThreshold: string,
): OutwardKind {
  if (h.placeOfSupply === '96') return 'exp';
  if (h.customerGstin) return 'b2b';
  if (h.taxRegime === 'inter' && new Decimal(h.grandTotal).gt(b2clThreshold)) return 'b2cl';
  return 'b2cs';
}

/** D5 (Q-GST-16): the last day a credit note may reduce the liability of an invoice dated `originalDate`. */
export function creditNoteDeadlineDate(originalDate: string, monthDay: string): string {
  const year = Number(originalDate.slice(0, 4));
  const month = Number(originalDate.slice(5, 7));
  const fyStartYear = month >= 4 ? year : year - 1;
  return `${fyStartYear + 1}-${monthDay}`;
}

/** D5: the one predicate for "too late to reduce the liability". A credit note with no original cannot be judged late. */
export function isLateCreditNote(cnDate: string, originalDate: string | null, monthDay: string): { late: boolean; deadline: string | null } {
  if (originalDate === null) return { late: false, deadline: null };
  const deadline = creditNoteDeadlineDate(originalDate, monthDay);
  return { late: cnDate > deadline, deadline };
}

type CnTarget = 'cdnr' | 'cdnur_b2cl' | 'cdnur_exp' | 'b2cs';

function creditNoteTarget(cn: OutwardDocument, input: Gstr1Input): CnTarget {
  if (cn.customerGstin) return 'cdnr';
  const orig = cn.original;
  const kind = orig
    ? classifyInvoice(orig, input.ruleAsOf('b2cl_invoice_threshold', orig.date))
    : classifyInvoice(cn, input.ruleAsOf('b2cl_invoice_threshold', cn.date));
  if (kind === 'b2cl') return 'cdnur_b2cl';
  if (kind === 'exp') return 'cdnur_exp';
  return 'b2cs'; // b2cs, or an unregistered credit note against a registered original (not expected)
}

// ---------------------------------------------------------------- accumulators

class Sums {
  taxable = ZERO;
  igst = ZERO;
  cgst = ZERO;
  sgst = ZERO;
  cess = ZERO;
  addLine(l: OutwardLine, sign = 1): void {
    this.taxable = this.taxable.plus(new Decimal(l.taxableAmount).times(sign));
    this.igst = this.igst.plus(new Decimal(l.igst).times(sign));
    this.cgst = this.cgst.plus(new Decimal(l.cgst).times(sign));
    this.sgst = this.sgst.plus(new Decimal(l.sgst).times(sign));
    this.cess = this.cess.plus(new Decimal(l.cess).times(sign));
  }
}

class SectionAcc extends Sums {
  docs = new Set<string>();
  value = ZERO;
  count = 0; // for sections that count rows rather than documents
  addDoc(id: string, value: Decimal): void {
    if (!this.docs.has(id)) {
      this.docs.add(id);
      this.value = this.value.plus(value);
    }
  }
}

interface AdvanceGroup {
  row: Pick<Gstr1AdvanceRow, 'placeOfSupply' | 'supplyType' | 'rate'>;
  sums: Sums;
}

function itemsOf(lines: OutwardLine[]): Gstr1Item[] {
  const byRate = new Map<string, Sums>();
  for (const l of lines) {
    const key = norm(l.taxRate);
    const s = byRate.get(key) ?? new Sums();
    s.addLine(l);
    byRate.set(key, s);
  }
  return [...byRate.entries()]
    .sort(([a], [b]) => new Decimal(a).comparedTo(b))
    .map(([rate, s]) => ({ rate, taxable: money(s.taxable), igst: money(s.igst), cgst: money(s.cgst), sgst: money(s.sgst), cess: money(s.cess) }));
}

function docRow(doc: OutwardDocument, taxable: OutwardLine[], subType: Gstr1DocRow['subType']): Gstr1DocRow {
  const total = new Sums();
  for (const l of taxable) total.addLine(l);
  return {
    documentId: doc.id,
    documentType: doc.docType,
    number: doc.number ?? '',
    date: doc.date,
    counterpartyName: doc.customerName,
    counterpartyGstin: doc.customerGstin,
    placeOfSupply: doc.placeOfSupply,
    invoiceValue: money(new Decimal(doc.grandTotal)),
    items: itemsOf(taxable),
    taxable: money(total.taxable),
    igst: money(total.igst),
    cgst: money(total.cgst),
    sgst: money(total.sgst),
    cess: money(total.cess),
    ...(doc.docType === 'credit_note' && doc.original ? { original: { number: doc.original.number, date: doc.original.date } } : {}),
    ...(doc.shop ? { viaShop: true } : {}),
    ...(subType ? { subType } : {}),
  };
}

const nilSupplyType = (d: OutwardDocument): Gstr1NilRow['supplyType'] => {
  const reg = d.customerGstin ? 'B2B' : 'B2C';
  return d.taxRegime === 'inter' ? (`INTR${reg}` as Gstr1NilRow['supplyType']) : (`INTRA${reg}` as Gstr1NilRow['supplyType']);
};
const NIL_ORDER: Gstr1NilRow['supplyType'][] = ['INTRB2B', 'INTRAB2B', 'INTRB2C', 'INTRAB2C'];

const byDateThenNumber = (a: Gstr1DocRow, b: Gstr1DocRow): number => a.date.localeCompare(b.date) || a.number.localeCompare(b.number);

// ---------------------------------------------------------------- main

export function computeGstr1(input: Gstr1Input): Gstr1Working {
  const { range } = input;
  const posted = input.documents.filter((d) => d.status === 'posted');

  const rows: Gstr1Working['rows'] = { b2b: [], b2cl: [], b2cs: [], cdnr: [], cdnur: [], exp: [], nil: [], at: [], atadj: [], hsn: [], docs: [], eco: [] };
  const acc = Object.fromEntries(GSTR1_SECTIONS.map((s) => [s, new SectionAcc()])) as Record<Gstr1Section, SectionAcc>;

  const b2cs = new Map<string, { pos: string; supply: 'INTRA' | 'INTER'; rate: string; sums: Sums }>();
  const nil = new Map<Gstr1NilRow['supplyType'], { nilRated: Decimal; exempt: Decimal; nonGst: Decimal }>();
  const nilDocs = new Set<string>();
  const lateCreditNotes: LateCreditNote[] = [];

  const addB2cs = (doc: OutwardDocument, taxable: OutwardLine[], sign: 1 | -1): void => {
    const supply = doc.taxRegime === 'inter' ? 'INTER' : 'INTRA';
    for (const l of taxable) {
      const rate = norm(l.taxRate);
      const key = `${doc.placeOfSupply}|${supply}|${rate}`;
      const entry = b2cs.get(key) ?? { pos: doc.placeOfSupply, supply, rate, sums: new Sums() };
      entry.sums.addLine(l, sign);
      b2cs.set(key, entry);
    }
    acc.b2cs.addDoc(doc.id, new Decimal(doc.grandTotal).times(sign));
  };

  const addNil = (doc: OutwardDocument, zero: OutwardLine[], sign: 1 | -1): void => {
    for (const l of zero) {
      const category = input.classifications.get(l.taxRateId) ?? 'nil_rated';
      const type = nilSupplyType(doc);
      const entry = nil.get(type) ?? { nilRated: ZERO, exempt: ZERO, nonGst: ZERO };
      const v = new Decimal(l.taxableAmount).times(sign);
      if (category === 'exempt') entry.exempt = entry.exempt.plus(v);
      else if (category === 'non_gst') entry.nonGst = entry.nonGst.plus(v);
      else entry.nilRated = entry.nilRated.plus(v);
      nil.set(type, entry);
      acc.nil.taxable = acc.nil.taxable.plus(v);
      acc.nil.value = acc.nil.value.plus(v);
    }
    if (zero.length > 0) nilDocs.add(doc.id);
  };

  const sectionAdd = (section: Gstr1Section, row: Gstr1DocRow, sign: 1 | -1 = 1): void => {
    const a = acc[section];
    a.docs.add(row.documentId);
    a.value = a.value.plus(new Decimal(row.invoiceValue).times(sign));
    a.taxable = a.taxable.plus(row.taxable);
    a.igst = a.igst.plus(row.igst);
    a.cgst = a.cgst.plus(row.cgst);
    a.sgst = a.sgst.plus(row.sgst);
    a.cess = a.cess.plus(row.cess);
  };

  const shops = new Map<string, { shop: ShopRef; sums: Sums }>();

  const hsnSplitFrom = input.ruleAsOf('hsn_b2b_b2c_split_from', range.to);
  const hsnSplit = range.months[0]! >= hsnSplitFrom;
  const hsn = new Map<string, { split: 'b2b' | 'b2c' | null; hsn: string; uqc: string; rate: string; qty: Decimal; total: Decimal; sums: Sums }>();

  for (const doc of posted) {
    const isCn = doc.docType === 'credit_note';
    let sign: 1 | -1 = 1;
    let counted = true;
    let target: CnTarget | null = null;

    if (isCn) {
      sign = -1;
      const verdict = isLateCreditNote(doc.date, doc.original?.date ?? null, input.ruleAsOf('credit_note_deadline', doc.date));
      if (verdict.late) {
        lateCreditNotes.push({ document: doc, deadline: verdict.deadline! });
        counted = false; // D5: excluded from every section and from the HSN summary
      } else {
        target = creditNoteTarget(doc, input);
      }
    }
    if (!counted) continue;

    // Table 14(a): the same sales once more, by the shop that collected tax at source on them.
    if (doc.shop) {
      const e = shops.get(doc.shop.id) ?? { shop: doc.shop, sums: new Sums() };
      for (const l of doc.lines) e.sums.addLine(l, sign);
      shops.set(doc.shop.id, e);
      for (const l of doc.lines) acc.eco.addLine(l, sign);
      acc.eco.addDoc(doc.id, new Decimal(doc.grandTotal).times(sign));
    }

    const zero = doc.lines.filter(isZeroLine);
    const taxable = doc.lines.filter((l) => !isZeroLine(l));

    // HSN summary (D6): every outward line, taxable and 0 %.
    const split: 'b2b' | 'b2c' | null = hsnSplit ? (doc.customerGstin ? 'b2b' : 'b2c') : null;
    for (const l of doc.lines) {
      const service = l.itemType === 'service';
      const uqc = service ? 'NA' : resolveUqc(l.unit, input.unitMappings, input.uqcCodes).uqc;
      const rate = norm(l.taxRate);
      const code = (l.hsnCode ?? '').trim();
      const key = `${split ?? '-'}|${code}|${uqc}|${rate}`;
      const e = hsn.get(key) ?? { split, hsn: code, uqc, rate, qty: ZERO, total: ZERO, sums: new Sums() };
      e.sums.addLine(l, sign);
      const lineValue = new Decimal(l.taxableAmount).plus(l.igst).plus(l.cgst).plus(l.sgst).plus(l.cess);
      e.total = e.total.plus(lineValue.times(sign));
      if (!service && l.quantity !== null && (!isCn || doc.creditNoteKind === 'return')) e.qty = e.qty.plus(new Decimal(l.quantity).times(sign));
      hsn.set(key, e);
    }

    // An export with no tax at all (under a letter of undertaking) is zero-rated, not nil-rated: Table 6A or 9B, "without payment".
    if (taxable.length === 0 && zero.length > 0 && (isCn ? target === 'cdnur_exp' : doc.placeOfSupply === '96')) {
      const row = docRow(doc, zero, isCn ? 'EXPWOP' : 'WOPAY');
      rows[isCn ? 'cdnur' : 'exp'].push(row);
      sectionAdd(isCn ? 'cdnur' : 'exp', row);
      continue;
    }

    // Table 8 (D3): 0 % lines never go to the document's section.
    addNil(doc, zero, sign);
    if (taxable.length === 0) continue;

    if (!isCn) {
      const kind = classifyInvoice(doc, input.ruleAsOf('b2cl_invoice_threshold', doc.date));
      if (kind === 'b2cs') addB2cs(doc, taxable, 1);
      else {
        const row = docRow(doc, taxable, kind === 'exp' ? 'WPAY' : kind === 'b2b' ? 'R' : undefined);
        rows[kind].push(row);
        sectionAdd(kind, row);
      }
    } else if (target === 'b2cs') {
      addB2cs(doc, taxable, -1);
    } else {
      const section = target === 'cdnr' ? 'cdnr' : 'cdnur';
      const row = docRow(doc, taxable, target === 'cdnr' ? 'R' : target === 'cdnur_b2cl' ? 'B2CL' : 'EXPWP');
      rows[section].push(row);
      sectionAdd(section, row);
    }
  }

  // B2CS rows.
  rows.b2cs = [...b2cs.values()]
    .sort((a, b) => a.pos.localeCompare(b.pos) || a.supply.localeCompare(b.supply) || new Decimal(a.rate).comparedTo(b.rate))
    .map((e) => ({
      placeOfSupply: e.pos,
      supplyType: e.supply,
      rate: e.rate,
      taxable: money(e.sums.taxable),
      igst: money(e.sums.igst),
      cgst: money(e.sums.cgst),
      sgst: money(e.sums.sgst),
      cess: money(e.sums.cess),
    }));
  for (const e of b2cs.values()) {
    acc.b2cs.taxable = acc.b2cs.taxable.plus(e.sums.taxable);
    acc.b2cs.igst = acc.b2cs.igst.plus(e.sums.igst);
    acc.b2cs.cgst = acc.b2cs.cgst.plus(e.sums.cgst);
    acc.b2cs.sgst = acc.b2cs.sgst.plus(e.sums.sgst);
    acc.b2cs.cess = acc.b2cs.cess.plus(e.sums.cess);
  }

  // Table 11 (T-6704). An advance and an invoice for it in the same period cancel out and are reported by the invoice alone.
  const advances = { at: new Map<string, AdvanceGroup>(), atadj: new Map<string, AdvanceGroup>() };
  const addAdvance = (table: 'at' | 'atadj', a: AdvanceForReturn, amounts: Pick<AdvanceForReturn, 'gross' | 'taxable' | 'igst' | 'cgst' | 'sgst' | 'cess'>, sign: 1 | -1): void => {
    const row = { placeOfSupply: a.placeOfSupply, supplyType: a.regime === 'inter' ? ('INTER' as const) : ('INTRA' as const), rate: norm(a.taxRate) };
    const key = `${row.placeOfSupply}|${row.supplyType}|${row.rate}`;
    const e = advances[table].get(key) ?? { row, sums: new Sums() };
    for (const into of [e.sums, acc[table]]) for (const h of ['taxable', 'igst', 'cgst', 'sgst', 'cess'] as const) into[h] = into[h].plus(new Decimal(amounts[h]).times(sign));
    acc[table].value = acc[table].value.plus(new Decimal(amounts.gross).times(sign));
    acc[table].docs.add(a.id);
    advances[table].set(key, e);
  };
  for (const a of input.advances) {
    const mine = a.uses.filter((u) => u.date >= range.from && u.date <= range.to);
    const receivedNow = a.date >= range.from && a.date <= range.to;
    if (receivedNow) {
      if (mine.reduce((left, u) => left.minus(u.gross), new Decimal(a.gross)).isZero()) continue;
      addAdvance('at', a, a, 1);
    }
    for (const u of mine) addAdvance(receivedNow ? 'at' : 'atadj', a, u, receivedNow ? -1 : 1);
  }
  for (const table of ['at', 'atadj'] as const) {
    rows[table] = [...advances[table].values()]
      .sort((a, b) => a.row.placeOfSupply.localeCompare(b.row.placeOfSupply) || a.row.supplyType.localeCompare(b.row.supplyType) || new Decimal(a.row.rate).comparedTo(b.row.rate))
      .map(({ row, sums }) => ({ ...row, taxable: money(sums.taxable), igst: money(sums.igst), cgst: money(sums.cgst), sgst: money(sums.sgst), cess: money(sums.cess) }));
  }

  // Nil rows.
  rows.nil = NIL_ORDER.filter((t) => nil.has(t)).map((t) => {
    const e = nil.get(t)!;
    return { supplyType: t, nilRated: money(e.nilRated), exempt: money(e.exempt), nonGst: money(e.nonGst) };
  });
  for (const id of nilDocs) acc.nil.docs.add(id);

  for (const s of ['b2b', 'b2cl', 'cdnr', 'cdnur', 'exp'] as const) rows[s].sort(byDateThenNumber);

  // HSN rows.
  rows.hsn = [...hsn.values()]
    .sort((a, b) => (a.split ?? '').localeCompare(b.split ?? '') || a.hsn.localeCompare(b.hsn) || a.uqc.localeCompare(b.uqc) || new Decimal(a.rate).comparedTo(b.rate))
    .map((e) => ({
      split: e.split,
      hsn: e.hsn,
      description: input.hsnDescriptions.get(e.hsn) ?? '',
      uqc: e.uqc,
      quantity: money(e.qty),
      rate: e.rate,
      totalValue: money(e.total),
      taxable: money(e.sums.taxable),
      igst: money(e.sums.igst),
      cgst: money(e.sums.cgst),
      sgst: money(e.sums.sgst),
      cess: money(e.sums.cess),
    }));
  for (const e of hsn.values()) {
    acc.hsn.value = acc.hsn.value.plus(e.total);
    acc.hsn.taxable = acc.hsn.taxable.plus(e.sums.taxable);
    acc.hsn.igst = acc.hsn.igst.plus(e.sums.igst);
    acc.hsn.cgst = acc.hsn.cgst.plus(e.sums.cgst);
    acc.hsn.sgst = acc.hsn.sgst.plus(e.sums.sgst);
    acc.hsn.cess = acc.hsn.cess.plus(e.sums.cess);
  }
  acc.hsn.count = rows.hsn.length;

  // Table 13 (D7): posted AND voided numbered documents, late credit notes included (they were issued).
  const series = new Map<string, { docType: 'invoice' | 'credit_note'; seriesKey: string; docs: OutwardDocument[] }>();
  for (const d of input.documents) {
    if (!d.number || !d.seriesKey) continue;
    const docType = d.docType === 'credit_note' ? 'credit_note' : 'invoice';
    const key = `${docType}|${d.seriesKey}`;
    const e = series.get(key) ?? { docType, seriesKey: d.seriesKey, docs: [] };
    e.docs.push(d);
    series.set(key, e);
  }
  const seqOf = (d: OutwardDocument): Decimal | null => (d.seriesSeq === null ? null : new Decimal(d.seriesSeq));
  rows.docs = [...series.values()]
    .sort((a, b) => (a.docType === b.docType ? a.seriesKey.localeCompare(b.seriesKey) : a.docType === 'invoice' ? -1 : 1))
    .map((e) => {
      const ordered = [...e.docs].sort((a, b) => {
        const sa = seqOf(a);
        const sb = seqOf(b);
        return sa && sb ? sa.comparedTo(sb) : (a.number ?? '').localeCompare(b.number ?? '');
      });
      const cancelled = e.docs.filter((d) => d.status === 'voided').length;
      return {
        docType: e.docType,
        seriesKey: e.seriesKey,
        from: ordered[0]!.number!,
        to: ordered[ordered.length - 1]!.number!,
        total: e.docs.length,
        cancelled,
        netIssued: e.docs.length - cancelled,
      };
    });
  rows.eco = [...shops.values()]
    .sort((a, b) => a.shop.name.localeCompare(b.shop.name))
    .map(({ shop, sums }) => ({
      shopId: shop.id, shopName: shop.name, shopGstin: shop.gstin, taxable: money(sums.taxable), igst: money(sums.igst), cgst: money(sums.cgst), sgst: money(sums.sgst), cess: money(sums.cess),
    }));
  acc.docs.count = rows.docs.reduce((n, r) => n + r.netIssued, 0);

  const sections: Gstr1SectionTotals[] = GSTR1_SECTIONS.map((section) => {
    const a = acc[section];
    const documentCount = section === 'hsn' || section === 'docs' ? a.count : a.docs.size;
    return {
      section,
      documentCount,
      invoiceValue: money(a.value),
      taxable: money(a.taxable),
      igst: money(a.igst),
      cgst: money(a.cgst),
      sgst: money(a.sgst),
      cess: money(a.cess),
    };
  });

  const net = new Sums();
  for (const s of ['b2b', 'b2cl', 'b2cs', 'exp', 'at'] as const) addTotals(net, acc[s], 1);
  for (const s of ['cdnr', 'cdnur', 'atadj'] as const) addTotals(net, acc[s], -1);

  return {
    period: input.period,
    range,
    rows,
    sections,
    totals: { taxable: money(net.taxable), igst: money(net.igst), cgst: money(net.cgst), sgst: money(net.sgst), cess: money(net.cess) },
    hsnSplit,
    lateCreditNotes,
    postedCount: posted.length,
  };
}

function addTotals(into: Sums, from: Sums, sign: 1 | -1): void {
  into.taxable = into.taxable.plus(from.taxable.times(sign));
  into.igst = into.igst.plus(from.igst.times(sign));
  into.cgst = into.cgst.plus(from.cgst.times(sign));
  into.sgst = into.sgst.plus(from.sgst.times(sign));
  into.cess = into.cess.plus(from.cess.times(sign));
}
