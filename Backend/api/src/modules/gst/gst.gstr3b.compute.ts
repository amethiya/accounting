import { computeSetOff, type Gstr3bHeads, type Gstr3bView, type GstSupplyCategory } from '@books/shared';
import { Decimal } from 'decimal.js';

import type { Gstr1Working } from './gst.gstr1.compute.js';
import type { InwardDocument } from '../purchase/purchase.gst.service.js';

/**
 * T-1907 D1-D5 - the pure GSTR-3B computation. No I/O: it is cut from the GSTR-1 working (never recomputed), the
 * period's posted inward documents and the already-resolved ITC figures. Money is `decimal.js`, strings out, 2 dp.
 * Nothing statutory is a constant here: the only fixed value is state code 96 (the portal's code for "Other Country").
 */

const ZERO = new Decimal(0);
const OTHER_COUNTRY = '96';

export type Heads = { igst: Decimal; cgst: Decimal; sgst: Decimal; cess: Decimal };
export const zeroHeads = (): Heads => ({ igst: ZERO, cgst: ZERO, sgst: ZERO, cess: ZERO });
const add = (a: Heads, b: Heads): Heads => ({ igst: a.igst.plus(b.igst), cgst: a.cgst.plus(b.cgst), sgst: a.sgst.plus(b.sgst), cess: a.cess.plus(b.cess) });
const sub = (a: Heads, b: Heads): Heads => ({ igst: a.igst.minus(b.igst), cgst: a.cgst.minus(b.cgst), sgst: a.sgst.minus(b.sgst), cess: a.cess.minus(b.cess) });
const scale = (a: Heads, sign: 1 | -1): Heads => (sign === 1 ? a : { igst: a.igst.negated(), cgst: a.cgst.negated(), sgst: a.sgst.negated(), cess: a.cess.negated() });
export const fmt = (h: Heads): Gstr3bHeads => ({ igst: h.igst.toFixed(2), cgst: h.cgst.toFixed(2), sgst: h.sgst.toFixed(2), cess: h.cess.toFixed(2) });
const d2 = (d: Decimal): string => d.toFixed(2);
const parse = (h: { igst: string; cgst: string; sgst: string; cess: string }): Heads => ({ igst: new Decimal(h.igst), cgst: new Decimal(h.cgst), sgst: new Decimal(h.sgst), cess: new Decimal(h.cess) });

export interface ItcFigures {
  claimable: Heads;
  deferred: Heads;
  deferredCount: number;
  blockedAndReversal: Heads;
  pastDeadline: Heads;
  pastDeadlineCount: number;
  fallback: boolean;
}

export interface Gstr3bInput {
  gstr1: Gstr1Working;
  inward: InwardDocument[];
  classifications: ReadonlyMap<string, GstSupplyCategory>;
  itc: ItcFigures;
}

export interface Gstr3bCore extends Omit<Gstr3bView, 'period' | 'range' | 'company' | 'basis' | 'booksCheck' | 'checks' | 'generatedAt'> {
  /** For the books check: the eligible non-RCM credit of documents dated in the period (books view, net of debit notes). */
  booksEligibleForward: Heads;
}

interface Taxable {
  taxable: Decimal;
  heads: Heads;
}
const zeroTaxable = (): Taxable => ({ taxable: ZERO, heads: zeroHeads() });
const addTaxable = (a: Taxable, taxable: Decimal, heads: Heads): Taxable => ({ taxable: a.taxable.plus(taxable), heads: add(a.heads, heads) });

export function computeGstr3b(input: Gstr3bInput): Gstr3bCore {
  const { gstr1, inward, classifications, itc } = input;
  const section = (s: string) => gstr1.sections.find((x) => x.section === s)!;
  const sectionTaxable = (s: string): Taxable => {
    const t = section(s);
    return { taxable: new Decimal(t.taxable), heads: parse(t) };
  };

  // ---- 3.1 (D1)
  const cdnurB2cl = gstr1.rows.cdnur.filter((r) => r.subType === 'B2CL');
  const cdnurExp = gstr1.rows.cdnur.filter((r) => r.subType === 'EXPWP' || r.subType === 'EXPWOP');
  const sumRows = (rows: Array<{ taxable: string; igst: string; cgst: string; sgst: string; cess: string }>): Taxable =>
    rows.reduce((acc, r) => addTaxable(acc, new Decimal(r.taxable), parse(r)), zeroTaxable());

  let a = zeroTaxable();
  for (const s of ['b2b', 'b2cl', 'b2cs', 'at']) a = addTaxable(a, sectionTaxable(s).taxable, sectionTaxable(s).heads);
  const cdnr = sectionTaxable('cdnr');
  const cdnurB2clSum = sumRows(cdnurB2cl);
  const used = sectionTaxable('atadj'); // T-6704: the invoice now carries the tax the advance paid
  a = { taxable: a.taxable.minus(cdnr.taxable).minus(cdnurB2clSum.taxable).minus(used.taxable), heads: sub(sub(sub(a.heads, cdnr.heads), cdnurB2clSum.heads), used.heads) };

  const exp = sectionTaxable('exp');
  const cdnurExpSum = sumRows(cdnurExp);
  const b = { taxable: exp.taxable.minus(cdnurExpSum.taxable), igst: exp.heads.igst.minus(cdnurExpSum.heads.igst), cess: exp.heads.cess.minus(cdnurExpSum.heads.cess) };

  let nilExempt = ZERO;
  let nonGstOut = ZERO;
  for (const r of gstr1.rows.nil) {
    nilExempt = nilExempt.plus(r.nilRated).plus(r.exempt);
    nonGstOut = nonGstOut.plus(r.nonGst);
  }

  // ---- inward documents: RCM (3.1(d)), RCM credit (4A(2), 4A(3)), forward credit books view, Table 5 (D4)
  let rcm = zeroTaxable();
  let imports = zeroHeads();
  let otherRcm = zeroHeads();
  let booksEligibleForward = zeroHeads();
  const t5 = { exemptNil: { inter: ZERO, intra: ZERO }, nonGst: { inter: ZERO, intra: ZERO } };
  for (const doc of inward) {
    const sign: 1 | -1 = doc.documentType === 'debit_note' ? -1 : 1;
    for (const l of doc.lines) {
      const heads = scale({ igst: new Decimal(l.igst), cgst: new Decimal(l.cgst), sgst: new Decimal(l.sgst), cess: new Decimal(l.cess) }, sign);
      const eligible = l.itcEligibility === 'eligible' && new Decimal(l.itcAmount).gt(0);
      if (l.reverseCharge) {
        rcm = addTaxable(rcm, new Decimal(l.taxable).times(sign), heads);
        if (eligible) {
          if (doc.supplierStateCode === OTHER_COUNTRY) imports = add(imports, heads);
          else otherRcm = add(otherRcm, heads);
        }
      } else if (eligible) {
        booksEligibleForward = add(booksEligibleForward, heads);
      }
      // Table 5: supplies within India only, so an import is left out. 0 % lines with a tax rate on file. A line with no rate is not classified and is left out (Q-GST-13 A).
      if (doc.supplierStateCode !== OTHER_COUNTRY && l.taxRateId !== null && new Decimal(l.taxRate).isZero() && new Decimal(l.cessRate).isZero()) {
        const value = new Decimal(l.taxable).times(sign);
        const kind = classifications.get(l.taxRateId) === 'non_gst' ? 'nonGst' : 'exemptNil';
        const dir = doc.taxRegime === 'inter' ? 'inter' : 'intra';
        t5[kind][dir] = t5[kind][dir].plus(value);
      }
    }
  }

  // ---- 3.2 (D2): inter-state supplies to unregistered persons, per place of supply, net of credit notes
  const pos = new Map<string, { taxable: Decimal; igst: Decimal }>();
  const bump = (place: string, taxable: Decimal, igst: Decimal): void => {
    const e = pos.get(place) ?? { taxable: ZERO, igst: ZERO };
    pos.set(place, { taxable: e.taxable.plus(taxable), igst: e.igst.plus(igst) });
  };
  for (const r of gstr1.rows.b2cl) bump(r.placeOfSupply, new Decimal(r.taxable), new Decimal(r.igst));
  for (const r of cdnurB2cl) bump(r.placeOfSupply, new Decimal(r.taxable).negated(), new Decimal(r.igst).negated());
  for (const r of gstr1.rows.b2cs) if (r.supplyType === 'INTER') bump(r.placeOfSupply, new Decimal(r.taxable), new Decimal(r.igst));
  const t32 = [...pos.entries()]
    .filter(([, v]) => !v.taxable.isZero() || !v.igst.isZero())
    .sort(([x], [y]) => x.localeCompare(y))
    .map(([placeOfSupply, v]) => ({ placeOfSupply, taxable: d2(v.taxable), igst: d2(v.igst) }));

  // ---- 4 (D3, Q-GST-15 A)
  const zero = zeroHeads();
  const a5 = add(itc.claimable, itc.blockedAndReversal);
  const a4 = zero;
  const totalA = add(add(add(add(zero, imports), otherRcm), a4), a5); // 4A(1) is 0
  const b1 = itc.blockedAndReversal;
  const c = sub(totalA, b1);

  // ---- 6.1 (D5)
  const liabilityOther: Heads = { igst: a.heads.igst.plus(b.igst), cgst: a.heads.cgst, sgst: a.heads.sgst, cess: a.heads.cess.plus(b.cess) };
  const setoff = computeSetOff(fmt(liabilityOther), fmt(c));
  const rcmCash = rcm.heads;
  const cashOther = parse(setoff.cashPayable);
  const cashTotal = ['igst', 'cgst', 'sgst', 'cess'].reduce((n, k) => n.plus(cashOther[k as keyof Heads]).plus(rcmCash[k as keyof Heads]), ZERO);

  const notClaimed: Gstr3bView['notClaimed'] = [];
  if (itc.deferredCount > 0) notClaimed.push({ documentCount: itc.deferredCount, heads: fmt(itc.deferred), reason: 'not_in_2b' });
  if (itc.pastDeadlineCount > 0) notClaimed.push({ documentCount: itc.pastDeadlineCount, heads: fmt(itc.pastDeadline), reason: 'past_deadline' });

  return {
    basisFallback: itc.fallback,
    t31: {
      a: { taxable: d2(a.taxable), ...fmt(a.heads) },
      b: { taxable: d2(b.taxable), igst: d2(b.igst), cess: d2(b.cess) },
      c: { taxable: d2(nilExempt) },
      d: { taxable: d2(rcm.taxable), ...fmt(rcm.heads) },
      e: { taxable: d2(nonGstOut) },
    },
    t311: { taxable: '0.00', igst: '0.00', cgst: '0.00', sgst: '0.00', cess: '0.00' },
    t32,
    t4: { a1: fmt(zero), a2: fmt(imports), a3: fmt(otherRcm), a4: fmt(a4), a5: fmt(a5), b1: fmt(b1), b2: fmt(zero), c: fmt(c), d1: fmt(zero), d2: fmt(itc.pastDeadline) },
    t5: {
      exemptNil: { inter: d2(t5.exemptNil.inter), intra: d2(t5.exemptNil.intra) },
      nonGst: { inter: d2(t5.nonGst.inter), intra: d2(t5.nonGst.intra) },
    },
    t51: { interest: fmt(zero), lateFee: { cgst: '0.00', sgst: '0.00' } },
    t61: {
      liability: { other: fmt(liabilityOther), rcm: fmt(rcmCash) },
      credit: fmt(c),
      utilisation: setoff.utilisation,
      cashPayable: { other: setoff.cashPayable, rcm: fmt(rcmCash), total: d2(cashTotal) },
      creditCarriedForward: setoff.creditCarriedForward,
    },
    notClaimed,
    booksEligibleForward,
  };
}
