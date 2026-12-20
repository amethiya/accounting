import { Decimal } from 'decimal.js';
/**
 * T-1906 D4/D5 - the pure, deterministic GSTR-2B to books match engine. No I/O, no clock. Decisions first (link,
 * ignore), then pass 1 (exact supplier GSTIN + normalised number) and pass 2 (probable), each one-to-one and greedy
 * by smallest total difference, ties broken by document date then id. Accept is applied last.
 */
const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export const ZERO = new D(0);
export const HEADS = ['taxable', 'igst', 'cgst', 'sgst', 'cess'];
export const docKey = (type, id) => `${type}:${id}`;
/** "PS0007" and "PS7" agree: zeros that directly follow a non-digit and precede a digit are dropped. */
const foldZeros = (key) => key.replace(/(?<=\D)0+(?=\d)/g, '');
const MS_DAY = 86_400_000;
const dayNumber = (iso) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / MS_DAY);
export function diffAmounts(p, b) {
    return {
        taxable: p.taxable.minus(b.taxable),
        igst: p.igst.minus(b.igst),
        cgst: p.cgst.minus(b.cgst),
        sgst: p.sgst.minus(b.sgst),
        cess: p.cess.minus(b.cess),
    };
}
const totalAbs = (d) => HEADS.reduce((s, h) => s.plus(d[h].abs()), ZERO);
const within = (d, tol) => HEADS.every((h) => d[h].abs().lte(tol));
/** Which kinds of books document a 2B document type can pair with. */
function compatible(portalType, bookType) {
    if (portalType === 'credit_note')
        return bookType === 'debit_note';
    return bookType === 'purchase_bill' || bookType === 'expense'; // invoice and 2B debit_note
}
/** A document without a supplier bill number cannot be matched, except a debit note (matched on amounts, pass 2). */
const matchable = (b) => b.documentType === 'debit_note' || b.numberKey !== null;
function sortPairs(pairs) {
    pairs.sort((a, b) => {
        const t = a.total.comparedTo(b.total);
        if (t !== 0)
            return t;
        if (a.book.date !== b.book.date)
            return a.book.date < b.book.date ? -1 : 1;
        if (a.book.id !== b.book.id)
            return a.book.id < b.book.id ? -1 : 1;
        return a.portal.rowKey < b.portal.rowKey ? -1 : a.portal.rowKey > b.portal.rowKey ? 1 : 0;
    });
}
export function runMatch(input) {
    const out = [];
    const bookByRef = new Map(input.books.map((b) => [docKey(b.documentType, b.id), b]));
    const usedBooks = new Set();
    const usedPortal = new Set();
    const pairedResult = new Map();
    const mkPair = (p, b, status) => ({
        rowKey: p.rowKey,
        portal: p,
        book: b,
        status,
        differences: diffAmounts(p.amounts, b.amounts),
        dateDiffers: p.docDate !== b.billDate,
        reason: null,
    });
    // 1. Decisions: ignore and link.
    for (const p of input.portal) {
        const dec = input.decisions.get(p.rowKey);
        if (!dec)
            continue;
        if (dec.action === 'ignore') {
            usedPortal.add(p.rowKey);
            pairedResult.set(p.rowKey, { rowKey: p.rowKey, portal: p, book: null, status: 'ignored', differences: null, dateDiffers: false, reason: null });
        }
        else if (dec.action === 'link') {
            const ref = docKey(dec.documentType, dec.documentId);
            const b = bookByRef.get(ref);
            if (b && !usedBooks.has(ref) && b.supplierGstin === p.supplierGstin) {
                usedBooks.add(ref);
                usedPortal.add(p.rowKey);
                pairedResult.set(p.rowKey, mkPair(p, b, 'matched_manual'));
            }
        }
    }
    const free = (b) => !usedBooks.has(docKey(b.documentType, b.id)) && !input.reservedDocs.has(b.id);
    // 2. Pass 1: exact key (1a, the stored normalised number) then the same key with zeros after a letter folded (1b:
    //    "PS0007" and "PS7"). Credit notes are never matched this way (our debit note carries no supplier note number).
    const pass1 = (keyOf) => {
        const byKey = new Map();
        for (const b of input.books) {
            if (b.numberKey === null)
                continue;
            const k = `${b.supplierGstin}|${keyOf(b.numberKey)}`;
            const list = byKey.get(k) ?? [];
            list.push(b);
            byKey.set(k, list);
        }
        const pairs = [];
        for (const p of input.portal) {
            if (usedPortal.has(p.rowKey) || p.docType === 'credit_note')
                continue;
            for (const b of byKey.get(`${p.supplierGstin}|${keyOf(p.docNumberKey)}`) ?? []) {
                if (!free(b) || !compatible(p.docType, b.documentType))
                    continue;
                const diff = diffAmounts(p.amounts, b.amounts);
                pairs.push({ portal: p, book: b, diff, total: totalAbs(diff) });
            }
        }
        sortPairs(pairs);
        for (const pr of pairs) {
            const ref = docKey(pr.book.documentType, pr.book.id);
            if (usedPortal.has(pr.portal.rowKey) || usedBooks.has(ref))
                continue;
            usedPortal.add(pr.portal.rowKey);
            usedBooks.add(ref);
            pairedResult.set(pr.portal.rowKey, mkPair(pr.portal, pr.book, within(pr.diff, input.tolerance(pr.portal.docDate)) ? 'matched' : 'mismatch'));
        }
    };
    pass1((k) => k);
    pass1(foldZeros);
    // 3. Pass 2: probable - same GSTIN, all heads within tolerance, document dates within 31 days.
    const byGstin = new Map();
    for (const b of input.books) {
        if (!matchable(b))
            continue;
        const list = byGstin.get(b.supplierGstin) ?? [];
        list.push(b);
        byGstin.set(b.supplierGstin, list);
    }
    const pass2 = [];
    for (const p of input.portal) {
        if (usedPortal.has(p.rowKey))
            continue;
        const tol = input.tolerance(p.docDate);
        for (const b of byGstin.get(p.supplierGstin) ?? []) {
            if (!free(b) || !compatible(p.docType, b.documentType))
                continue;
            if (Math.abs(dayNumber(p.docDate) - dayNumber(b.billDate)) > 31)
                continue;
            const diff = diffAmounts(p.amounts, b.amounts);
            if (!within(diff, tol))
                continue;
            pass2.push({ portal: p, book: b, diff, total: totalAbs(diff) });
        }
    }
    sortPairs(pass2);
    for (const pr of pass2) {
        const ref = docKey(pr.book.documentType, pr.book.id);
        if (usedPortal.has(pr.portal.rowKey) || usedBooks.has(ref))
            continue;
        usedPortal.add(pr.portal.rowKey);
        usedBooks.add(ref);
        pairedResult.set(pr.portal.rowKey, mkPair(pr.portal, pr.book, 'probable'));
    }
    // 4. Accept turns a probable or mismatch pair into a manual match.
    for (const [rowKey, row] of pairedResult) {
        if (input.decisions.get(rowKey)?.action === 'accept' && (row.status === 'probable' || row.status === 'mismatch')) {
            row.status = 'matched_manual';
        }
    }
    // 5. Results, in 2B order, then the leftovers.
    for (const p of input.portal) {
        out.push(pairedResult.get(p.rowKey) ?? { rowKey: p.rowKey, portal: p, book: null, status: 'portal_only', differences: null, dateDiffers: false, reason: null });
    }
    for (const b of input.books) {
        if (usedBooks.has(docKey(b.documentType, b.id)))
            continue;
        if (b.date < input.period.from || b.date > input.period.to)
            continue;
        out.push({
            rowKey: null,
            portal: null,
            book: b,
            status: 'books_only',
            differences: null,
            dateDiffers: false,
            reason: matchable(b) ? null : 'no_supplier_bill_number',
        });
    }
    return out;
}
/** Engine status of one portal row ignoring its own decision (used to validate `accept` and `ignore`). */
export function statusWithout(input, rowKey) {
    const decisions = new Map(input.decisions);
    decisions.delete(rowKey);
    return runMatch({ ...input, decisions }).find((r) => r.rowKey === rowKey)?.status ?? null;
}
//# sourceMappingURL=gst.itc-match.engine.js.map