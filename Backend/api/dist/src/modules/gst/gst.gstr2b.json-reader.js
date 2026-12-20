import { GSTIN_SHAPE_RE } from '@books/shared';
import { Decimal } from 'decimal.js';
/** The text is not a GSTR-2B JSON document at all. */
export class Gst2bJsonInvalidError extends Error {
    constructor(detail) {
        super(detail);
        this.name = 'Gst2bJsonInvalidError';
    }
}
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const asArray = (v) => (Array.isArray(v) ? v : []);
const str = (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : typeof v === 'number' ? String(v) : null);
/** A JSON amount to a Decimal: via its shortest decimal text, never float arithmetic. Null when it is not a number. */
function amount(v) {
    if (v === undefined || v === null || v === '')
        return new Decimal(0);
    if (typeof v !== 'number' && typeof v !== 'string')
        return null;
    try {
        const d = new Decimal(String(v));
        return d.isFinite() ? d : null;
    }
    catch {
        return null;
    }
}
/** `dd-mm-yyyy` (portal) or `yyyy-mm-dd` to `YYYY-MM-DD`; null when it is not a real calendar date. */
export function toIsoDate(v) {
    const text = str(v);
    if (!text)
        return null;
    let y;
    let m;
    let d;
    let match = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(text);
    if (match) {
        [, d, m, y] = match;
    }
    else if ((match = /^(\d{4})-(\d{2})-(\d{2})/.exec(text))) {
        [, y, m, d] = match;
    }
    else {
        return null;
    }
    const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
    if (date.getUTCFullYear() !== Number(y) || date.getUTCMonth() !== Number(m) - 1 || date.getUTCDate() !== Number(d))
        return null;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
}
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** `092026`, `09-2026` or `Sep-2026` to `MMYYYY`; null otherwise. */
function toMonthPeriod(v) {
    const text = str(v);
    if (!text)
        return null;
    const numeric = /^(0[1-9]|1[0-2])[-/]?(\d{4})$/.exec(text);
    if (numeric)
        return `${numeric[1]}${numeric[2]}`;
    const named = /^([A-Za-z]{3})[A-Za-z]*[-/ ]?(\d{4})$/.exec(text);
    const idx = named ? MONTHS.indexOf(named[1].toLowerCase()) : -1;
    return named && idx >= 0 ? `${String(idx + 1).padStart(2, '0')}${named[2]}` : null;
}
/** Sums `items` (or the older `itms`); a document with no item list falls back to its own totals. Null when a value is unreadable. */
function sumItems(doc) {
    const items = asArray(doc.items ?? doc.itms);
    const sources = items.length > 0 ? items.filter(isObject) : [doc];
    const total = { taxable: new Decimal(0), igst: new Decimal(0), cgst: new Decimal(0), sgst: new Decimal(0), cess: new Decimal(0) };
    for (const item of sources) {
        // Older exports nest the amounts under `itm_det`.
        const src = isObject(item.itm_det) ? item.itm_det : item;
        const values = [amount(src.txval), amount(src.igst ?? src.iamt), amount(src.cgst ?? src.camt), amount(src.sgst ?? src.samt), amount(src.cess ?? src.csamt)];
        if (values.some((v) => v === null))
            return null;
        total.taxable = total.taxable.plus(values[0]);
        total.igst = total.igst.plus(values[1]);
        total.cgst = total.cgst.plus(values[2]);
        total.sgst = total.sgst.plus(values[3]);
        total.cess = total.cess.plus(values[4]);
    }
    return total;
}
const money = (d) => d.toFixed(2);
/** Counts documents inside an entry of a section that is skipped (`doclist`, `boe`, or the entry itself). */
function countSkipped(entries) {
    let n = 0;
    for (const entry of entries) {
        if (isObject(entry)) {
            const inner = asArray(entry.doclist ?? entry.boe ?? entry.docs);
            n += inner.length > 0 ? inner.length : 1;
        }
        else {
            n += 1;
        }
    }
    return n;
}
export function readGstr2bJson(text) {
    let root;
    try {
        root = JSON.parse(text);
    }
    catch {
        throw new Gst2bJsonInvalidError('Not valid JSON.');
    }
    if (!isObject(root) || !isObject(root.data))
        throw new Gst2bJsonInvalidError('No "data" object.');
    const data = root.data;
    const docdata = isObject(data.docdata) ? data.docdata : null;
    if (!docdata)
        throw new Gst2bJsonInvalidError('No "docdata" object.');
    const warnings = [];
    const rows = [];
    let seq = 0;
    const push = (section, supplier, doc, docType, numberKey, original) => {
        seq += 1;
        const where = `${section} document ${seq}`;
        const supplierGstin = (str(supplier.ctin) ?? '').toUpperCase();
        if (!GSTIN_SHAPE_RE.test(supplierGstin)) {
            warnings.push({ code: 'SUPPLIER_GSTIN_INVALID', detail: `${where}: supplier GSTIN is not valid; skipped.` });
            return;
        }
        const docNumber = str(doc[numberKey]);
        if (!docNumber) {
            warnings.push({ code: 'DOC_NUMBER_MISSING', detail: `${where}: no document number; skipped.` });
            return;
        }
        const docDate = toIsoDate(doc.dt);
        if (!docDate) {
            warnings.push({ code: 'DATE_UNREADABLE', detail: `${where}: document date is not readable; skipped.` });
            return;
        }
        const totals = sumItems(doc);
        const invoiceValue = amount(doc.val);
        if (!totals || invoiceValue === null) {
            warnings.push({ code: 'AMOUNT_UNREADABLE', detail: `${where}: an amount is not readable; skipped.` });
            return;
        }
        const pos = str(doc.pos);
        rows.push({
            section,
            docType,
            supplierGstin,
            supplierName: str(supplier.trdnm),
            docNumber,
            docDate,
            originalDocNumber: original.number,
            originalDocDate: original.date,
            placeOfSupply: pos && /^\d{2}$/.test(pos) ? pos : null,
            reverseCharge: (str(doc.rev) ?? 'N').toUpperCase() === 'Y',
            itcAvailable: (str(doc.itcavl) ?? 'Y').toUpperCase() !== 'N',
            itcUnavailableReason: str(doc.rsn),
            invoiceType: str(doc.typ),
            invoiceValue: money(invoiceValue),
            taxable: money(totals.taxable),
            igst: money(totals.igst),
            cgst: money(totals.cgst),
            sgst: money(totals.sgst),
            cess: money(totals.cess),
            supplierPeriod: toMonthPeriod(supplier.supprd),
            supplierFilingDate: toIsoDate(supplier.supfildt),
        });
    };
    for (const supplier of asArray(docdata.b2b).filter(isObject)) {
        for (const inv of asArray(supplier.inv).filter(isObject))
            push('b2b', supplier, inv, 'invoice', 'inum', { number: null, date: null });
    }
    for (const supplier of asArray(docdata.b2ba).filter(isObject)) {
        for (const inv of asArray(supplier.inv).filter(isObject)) {
            push('b2ba', supplier, inv, 'invoice', 'inum', { number: str(inv.oinum), date: toIsoDate(inv.oidt) });
        }
    }
    const noteType = (note) => ((str(note.typ) ?? 'C').toUpperCase().startsWith('D') ? 'debit_note' : 'credit_note');
    for (const supplier of asArray(docdata.cdnr).filter(isObject)) {
        for (const note of asArray(supplier.nt).filter(isObject))
            push('cdnr', supplier, note, noteType(note), 'ntnum', { number: null, date: null });
    }
    for (const supplier of asArray(docdata.cdnra).filter(isObject)) {
        for (const note of asArray(supplier.nt).filter(isObject)) {
            push('cdnra', supplier, note, noteType(note), 'ntnum', { number: str(note.ontnum ?? note.ont_num), date: toIsoDate(note.ontdt ?? note.ont_dt) });
        }
    }
    const skipped = [];
    for (const section of ['isd', 'isda', 'impg', 'impgsez']) {
        const count = countSkipped(asArray(docdata[section]));
        if (count > 0)
            skipped.push({ section, count });
    }
    return {
        gstin: str(data.gstin)?.toUpperCase() ?? null,
        returnPeriod: toMonthPeriod(data.rtnprd),
        generatedOn: toIsoDate(data.gendt),
        rows,
        skipped,
        warnings,
    };
}
//# sourceMappingURL=gst.gstr2b.json-reader.js.map