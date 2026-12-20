import { periodRange, } from '@books/shared';
import { Decimal } from 'decimal.js';
import { createHash } from 'node:crypto';
import { getSummary as getGstr1Summary } from './gst.gstr1.service.js';
import { buildGstr3bWorking } from './gst.gstr3b.service.js';
import { claimedRowKeys } from './gst.itc-match.service.js';
import { AppError } from '../../common/errors.js';
import * as expensesGst from '../expenses/expenses.gst.service.js';
import * as purchaseGst from '../purchase/purchase.gst.service.js';
import * as salesGst from '../sales/sales.gst.service.js';
/**
 * T-1908 D2/D5 (Q-GST-17 A) - what a prepared or filed return contained, and the comparison with the books today.
 * The snapshot is the working view plus one fingerprinted entry per document used. Nothing here writes; the service
 * stores it. Money is decimal strings throughout.
 */
export const SNAPSHOT_MAX_BYTES = 5 * 1024 * 1024;
const HEADS = ['taxable', 'igst', 'cgst', 'sgst', 'cess'];
const d2 = (d) => d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
function sum(lines) {
    const acc = { taxable: new Decimal(0), igst: new Decimal(0), cgst: new Decimal(0), sgst: new Decimal(0), cess: new Decimal(0) };
    for (const l of lines)
        for (const h of HEADS)
            acc[h] = acc[h].plus(l[h]);
    return { taxable: d2(acc.taxable), igst: d2(acc.igst), cgst: d2(acc.cgst), sgst: d2(acc.sgst), cess: d2(acc.cess) };
}
export function fingerprintOf(f) {
    return createHash('sha256')
        .update([f.date, f.gstin ?? '', f.placeOfSupply, f.taxable, f.igst, f.cgst, f.sgst, f.cess].join('|'))
        .digest('hex');
}
function toDoc(type, id, number, facts) {
    return { type, id, number, date: facts.date, fingerprint: fingerprintOf(facts), facts };
}
async function outwardDocs(ctx, range) {
    const docs = await salesGst.listOutwardDocuments({ client: ctx.client, companyId: ctx.companyId }, range);
    return docs
        .filter((d) => d.status === 'posted')
        .map((d) => {
        const t = sum(d.lines.map((l) => ({ taxable: l.taxableAmount, igst: l.igst, cgst: l.cgst, sgst: l.sgst, cess: l.cess })));
        return toDoc(d.docType, d.id, d.number, { date: d.date, gstin: d.customerGstin, placeOfSupply: d.placeOfSupply, ...t });
    });
}
async function inwardDocs(ctx, range) {
    const c = { client: ctx.client, companyId: ctx.companyId };
    const [purchase, expenses] = await Promise.all([purchaseGst.listInwardDocuments(c, range), expensesGst.listInwardDocuments(c, range)]);
    return [...purchase, ...expenses].map((d) => {
        const t = sum(d.lines.map((l) => ({ taxable: l.taxable, igst: l.igst, cgst: l.cgst, sgst: l.sgst, cess: l.cess })));
        return toDoc(d.documentType, d.id, d.number, { date: d.date, gstin: d.supplierGstin, placeOfSupply: d.placeOfSupply, ...t });
    });
}
const byKey = (a, b) => (a.type + a.id).localeCompare(b.type + b.id);
/** Builds the snapshot of the return as the books stand now. Throws the working's own errors (not registered, bad period). */
export async function buildSnapshot(ctx, returnType, period) {
    const range = periodRange(period);
    const takenAt = new Date().toISOString();
    if (returnType === 'gstr1') {
        const [summary, documents] = await Promise.all([getGstr1Summary(ctx, period), outwardDocs(ctx, range)]);
        return { returnType, period, takenAt, totals: { ...summary.totals }, documents: documents.sort(byKey), summary };
    }
    const view = await buildGstr3bWorking(ctx, period);
    const [outward, inward] = await Promise.all([outwardDocs(ctx, range), inwardDocs(ctx, range)]);
    const itcRowKeys = [];
    for (const month of range.months)
        itcRowKeys.push(...(await claimedRowKeys(ctx, month)));
    const a = view.t31.a;
    return {
        returnType,
        period,
        takenAt,
        totals: { taxable: a.taxable, igst: a.igst, cgst: a.cgst, sgst: a.sgst, cess: a.cess },
        documents: [...outward, ...inward].sort(byKey),
        view,
        itcRowKeys: itcRowKeys.sort(),
    };
}
/** Hash of the content that matters (not the time it was taken, not the working's generated-at stamp). */
export function snapshotHash(s) {
    return createHash('sha256')
        .update(JSON.stringify({ totals: s.totals, documents: s.documents.map((d) => [d.type, d.id, d.fingerprint]), itc: s.itcRowKeys ?? [] }))
        .digest('hex');
}
/** D2: a snapshot over 5 MB is refused (and `architect` told). */
export function assertSnapshotSize(s) {
    if (Buffer.byteLength(JSON.stringify(s), 'utf8') > SNAPSHOT_MAX_BYTES)
        throw new AppError('GST_SNAPSHOT_TOO_LARGE');
}
const driftDoc = (d) => ({
    type: d.type,
    id: d.id,
    number: d.number,
    date: d.date,
    taxable: d.facts.taxable,
    igst: d.facts.igst,
    cgst: d.facts.cgst,
    sgst: d.facts.sgst,
    cess: d.facts.cess,
});
/** D5: the documents and totals that differ between what was stored and what the books say now. */
export function diffSnapshots(stored, current, status) {
    const before = new Map(stored.documents.map((d) => [d.type + d.id, d]));
    const after = new Map(current.documents.map((d) => [d.type + d.id, d]));
    const added = [];
    const removed = [];
    const changed = [];
    for (const [k, now] of after) {
        const was = before.get(k);
        if (!was)
            added.push(driftDoc(now));
        else if (was.fingerprint !== now.fingerprint)
            changed.push({ ...driftDoc(now), before: was.facts, after: now.facts });
    }
    for (const [k, was] of before)
        if (!after.has(k))
            removed.push(driftDoc(was));
    const delta = (h) => d2(new Decimal(current.totals[h]).minus(stored.totals[h]));
    return {
        returnType: stored.returnType,
        period: stored.period,
        status,
        snapshotAt: stored.takenAt,
        added,
        removed,
        changed,
        totalsDelta: { taxable: delta('taxable'), igst: delta('igst'), cgst: delta('cgst'), sgst: delta('sgst'), cess: delta('cess') },
    };
}
export const driftCountOf = (v) => v.added.length + v.removed.length + v.changed.length;
//# sourceMappingURL=gst.periods.snapshot.js.map