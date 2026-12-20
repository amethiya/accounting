import { GSTR1_SECTIONS, resolveUqc, } from '@books/shared';
import { Decimal } from 'decimal.js';
const ZERO = new Decimal(0);
const money = (d) => d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
const norm = (v) => new Decimal(v).toString();
export const isZeroLine = (l) => new Decimal(l.taxRate).isZero() && new Decimal(l.cessRate).isZero();
// ---------------------------------------------------------------- classification
/** D2: which GSTR-1 section a (non-credit-note) invoice belongs to. POS 96 is an export; 97 follows the normal rules. */
export function classifyInvoice(h, b2clThreshold) {
    if (h.placeOfSupply === '96')
        return 'exp';
    if (h.customerGstin)
        return 'b2b';
    if (h.taxRegime === 'inter' && new Decimal(h.grandTotal).gt(b2clThreshold))
        return 'b2cl';
    return 'b2cs';
}
/** D5 (Q-GST-16): the last day a credit note may reduce the liability of an invoice dated `originalDate`. */
export function creditNoteDeadlineDate(originalDate, monthDay) {
    const year = Number(originalDate.slice(0, 4));
    const month = Number(originalDate.slice(5, 7));
    const fyStartYear = month >= 4 ? year : year - 1;
    return `${fyStartYear + 1}-${monthDay}`;
}
/** D5: the one predicate for "too late to reduce the liability". A credit note with no original cannot be judged late. */
export function isLateCreditNote(cnDate, originalDate, monthDay) {
    if (originalDate === null)
        return { late: false, deadline: null };
    const deadline = creditNoteDeadlineDate(originalDate, monthDay);
    return { late: cnDate > deadline, deadline };
}
function creditNoteTarget(cn, input) {
    if (cn.customerGstin)
        return 'cdnr';
    const orig = cn.original;
    const kind = orig
        ? classifyInvoice(orig, input.ruleAsOf('b2cl_invoice_threshold', orig.date))
        : classifyInvoice(cn, input.ruleAsOf('b2cl_invoice_threshold', cn.date));
    if (kind === 'b2cl')
        return 'cdnur_b2cl';
    if (kind === 'exp')
        return 'cdnur_exp';
    return 'b2cs'; // b2cs, or an unregistered credit note against a registered original (not expected)
}
// ---------------------------------------------------------------- accumulators
class Sums {
    taxable = ZERO;
    igst = ZERO;
    cgst = ZERO;
    sgst = ZERO;
    cess = ZERO;
    addLine(l, sign = 1) {
        this.taxable = this.taxable.plus(new Decimal(l.taxableAmount).times(sign));
        this.igst = this.igst.plus(new Decimal(l.igst).times(sign));
        this.cgst = this.cgst.plus(new Decimal(l.cgst).times(sign));
        this.sgst = this.sgst.plus(new Decimal(l.sgst).times(sign));
        this.cess = this.cess.plus(new Decimal(l.cess).times(sign));
    }
}
class SectionAcc extends Sums {
    docs = new Set();
    value = ZERO;
    count = 0; // for sections that count rows rather than documents
    addDoc(id, value) {
        if (!this.docs.has(id)) {
            this.docs.add(id);
            this.value = this.value.plus(value);
        }
    }
}
function itemsOf(lines) {
    const byRate = new Map();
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
function docRow(doc, taxable, subType) {
    const total = new Sums();
    for (const l of taxable)
        total.addLine(l);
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
        ...(subType ? { subType } : {}),
    };
}
const nilSupplyType = (d) => {
    const reg = d.customerGstin ? 'B2B' : 'B2C';
    return d.taxRegime === 'inter' ? `INTR${reg}` : `INTRA${reg}`;
};
const NIL_ORDER = ['INTRB2B', 'INTRAB2B', 'INTRB2C', 'INTRAB2C'];
const byDateThenNumber = (a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number);
// ---------------------------------------------------------------- main
export function computeGstr1(input) {
    const { range } = input;
    const posted = input.documents.filter((d) => d.status === 'posted');
    const rows = { b2b: [], b2cl: [], b2cs: [], cdnr: [], cdnur: [], exp: [], nil: [], hsn: [], docs: [] };
    const acc = Object.fromEntries(GSTR1_SECTIONS.map((s) => [s, new SectionAcc()]));
    const b2cs = new Map();
    const nil = new Map();
    const nilDocs = new Set();
    const lateCreditNotes = [];
    const addB2cs = (doc, taxable, sign) => {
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
    const addNil = (doc, zero, sign) => {
        for (const l of zero) {
            const category = input.classifications.get(l.taxRateId) ?? 'nil_rated';
            const type = nilSupplyType(doc);
            const entry = nil.get(type) ?? { nilRated: ZERO, exempt: ZERO, nonGst: ZERO };
            const v = new Decimal(l.taxableAmount).times(sign);
            if (category === 'exempt')
                entry.exempt = entry.exempt.plus(v);
            else if (category === 'non_gst')
                entry.nonGst = entry.nonGst.plus(v);
            else
                entry.nilRated = entry.nilRated.plus(v);
            nil.set(type, entry);
            acc.nil.taxable = acc.nil.taxable.plus(v);
            acc.nil.value = acc.nil.value.plus(v);
        }
        if (zero.length > 0)
            nilDocs.add(doc.id);
    };
    const sectionAdd = (section, row, sign = 1) => {
        const a = acc[section];
        a.docs.add(row.documentId);
        a.value = a.value.plus(new Decimal(row.invoiceValue).times(sign));
        a.taxable = a.taxable.plus(row.taxable);
        a.igst = a.igst.plus(row.igst);
        a.cgst = a.cgst.plus(row.cgst);
        a.sgst = a.sgst.plus(row.sgst);
        a.cess = a.cess.plus(row.cess);
    };
    const hsnSplitFrom = input.ruleAsOf('hsn_b2b_b2c_split_from', range.to);
    const hsnSplit = range.months[0] >= hsnSplitFrom;
    const hsn = new Map();
    for (const doc of posted) {
        const isCn = doc.docType === 'credit_note';
        let sign = 1;
        let counted = true;
        let target = null;
        if (isCn) {
            sign = -1;
            const verdict = isLateCreditNote(doc.date, doc.original?.date ?? null, input.ruleAsOf('credit_note_deadline', doc.date));
            if (verdict.late) {
                lateCreditNotes.push({ document: doc, deadline: verdict.deadline });
                counted = false; // D5: excluded from every section and from the HSN summary
            }
            else {
                target = creditNoteTarget(doc, input);
            }
        }
        if (!counted)
            continue;
        const zero = doc.lines.filter(isZeroLine);
        const taxable = doc.lines.filter((l) => !isZeroLine(l));
        // HSN summary (D6): every outward line, taxable and 0 %.
        const split = hsnSplit ? (doc.customerGstin ? 'b2b' : 'b2c') : null;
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
            if (!service && l.quantity !== null && (!isCn || doc.creditNoteKind === 'return'))
                e.qty = e.qty.plus(new Decimal(l.quantity).times(sign));
            hsn.set(key, e);
        }
        // Table 8 (D3): 0 % lines never go to the document's section.
        addNil(doc, zero, sign);
        if (taxable.length === 0)
            continue;
        if (!isCn) {
            const kind = classifyInvoice(doc, input.ruleAsOf('b2cl_invoice_threshold', doc.date));
            if (kind === 'b2cs')
                addB2cs(doc, taxable, 1);
            else {
                const row = docRow(doc, taxable, kind === 'exp' ? 'WPAY' : kind === 'b2b' ? 'R' : undefined);
                rows[kind].push(row);
                sectionAdd(kind, row);
            }
        }
        else if (target === 'b2cs') {
            addB2cs(doc, taxable, -1);
        }
        else {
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
    // Nil rows.
    rows.nil = NIL_ORDER.filter((t) => nil.has(t)).map((t) => {
        const e = nil.get(t);
        return { supplyType: t, nilRated: money(e.nilRated), exempt: money(e.exempt), nonGst: money(e.nonGst) };
    });
    for (const id of nilDocs)
        acc.nil.docs.add(id);
    for (const s of ['b2b', 'b2cl', 'cdnr', 'cdnur', 'exp'])
        rows[s].sort(byDateThenNumber);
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
    const series = new Map();
    for (const d of input.documents) {
        if (!d.number || !d.seriesKey)
            continue;
        const docType = d.docType === 'credit_note' ? 'credit_note' : 'invoice';
        const key = `${docType}|${d.seriesKey}`;
        const e = series.get(key) ?? { docType, seriesKey: d.seriesKey, docs: [] };
        e.docs.push(d);
        series.set(key, e);
    }
    const seqOf = (d) => (d.seriesSeq === null ? null : new Decimal(d.seriesSeq));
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
            from: ordered[0].number,
            to: ordered[ordered.length - 1].number,
            total: e.docs.length,
            cancelled,
            netIssued: e.docs.length - cancelled,
        };
    });
    acc.docs.count = rows.docs.reduce((n, r) => n + r.netIssued, 0);
    const sections = GSTR1_SECTIONS.map((section) => {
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
    for (const s of ['b2b', 'b2cl', 'b2cs', 'exp'])
        addTotals(net, acc[s], 1);
    for (const s of ['cdnr', 'cdnur'])
        addTotals(net, acc[s], -1);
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
function addTotals(into, from, sign) {
    into.taxable = into.taxable.plus(from.taxable.times(sign));
    into.igst = into.igst.plus(from.igst.times(sign));
    into.cgst = into.cgst.plus(from.cgst.times(sign));
    into.sgst = into.sgst.plus(from.sgst.times(sign));
    into.cess = into.cess.plus(from.cess.times(sign));
}
//# sourceMappingURL=gst.gstr1.compute.js.map