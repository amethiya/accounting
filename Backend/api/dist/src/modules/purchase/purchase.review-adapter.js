import { INDIAN_STATES, stateKindOf } from '@books/shared';
import { Decimal } from 'decimal.js';
import { BILL_SPEC, post as postBill } from './purchase.bills.service.js';
import * as repo from './purchase.documents.repository.js';
import * as core from './purchase.documents.service.js';
import { AppError } from '../../common/errors.js';
import * as accountingService from '../accounting/accounting.service.js';
import * as mastersService from '../masters/masters.service.js';
import { registerReviewAdapter } from '../review/review.service.js';
const CANCELLED_REASON = 'Cancelled before approval';
async function loadHeader(ctx, type, id, lock) {
    const header = await repo.findHeader(ctx.client, ctx.companyId, id, lock);
    if (!header || header.docType !== type)
        throw new AppError('REVIEW_DOCUMENT_NOT_FOUND');
    return header;
}
const stateName = (code) => INDIAN_STATES.find((s) => s.code === code)?.name ?? null;
const yesNo = (b) => (b ? 'yes' : 'no');
function discountText(l) {
    if (!l.discountKind || l.discountValue === null)
        return null;
    const value = new Decimal(l.discountValue);
    return l.discountKind === 'percent' ? `${value.toFixed()} %` : `₹ ${value.toFixed(2)}`;
}
function snapshotOf(type, header, lines, purchaseLedgerName, attachmentCount, ext = {}) {
    const L = `review.${type}`;
    const intra = header.taxRegime === 'intra';
    const ut = intra ? stateKindOf(header.placeOfSupply) === 'ut' : false;
    const text = (key, value) => ({ key, labelKey: `${L}.field.${key}`, kind: 'text', value, display: null });
    const omit = new Set(ext.omitFields ?? []);
    return {
        schemaVersion: 1,
        fields: [
            {
                key: 'supplier',
                labelKey: `${L}.field.supplier`,
                kind: 'ref',
                value: header.supplierId,
                display: `${header.supplierName} (${header.supplierGstin ?? 'Unregistered'})`,
            },
            text('supplierBillNumber', header.supplierBillNumber),
            { key: 'supplierBillDate', labelKey: `${L}.field.supplierBillDate`, kind: 'date', value: header.supplierBillDate, display: null },
            { key: 'date', labelKey: `${L}.field.date`, kind: 'date', value: header.date, display: null },
            { key: 'dueDate', labelKey: `${L}.field.dueDate`, kind: 'date', value: header.dueDate, display: null },
            { key: 'placeOfSupply', labelKey: `${L}.field.placeOfSupply`, kind: 'enum', value: header.placeOfSupply, display: stateName(header.placeOfSupply) },
            { key: 'pricesIncludeTax', labelKey: `${L}.field.pricesIncludeTax`, kind: 'enum', value: yesNo(header.pricesIncludeTax), display: null },
            { key: 'purchaseLedger', labelKey: `${L}.field.purchaseLedger`, kind: 'ref', value: header.purchaseLedgerId, display: purchaseLedgerName },
            { key: 'supplierBillTotal', labelKey: `${L}.field.supplierBillTotal`, kind: 'money', value: header.supplierBillTotal, display: null },
            { key: 'attachments', labelKey: `${L}.field.attachments`, kind: 'number', value: String(attachmentCount), display: null },
            text('notes', header.notes),
            ...(ext.fields ?? []),
        ].filter((f) => !omit.has(f.key)),
        tables: [
            {
                key: 'lines',
                labelKey: `${L}.table.lines`,
                columns: [
                    { key: 'item', labelKey: `${L}.column.item`, kind: 'ref' },
                    { key: 'hsn', labelKey: `${L}.column.hsn`, kind: 'text' },
                    { key: 'quantity', labelKey: `${L}.column.quantity`, kind: 'number' },
                    { key: 'unit', labelKey: `${L}.column.unit`, kind: 'text' },
                    { key: 'rate', labelKey: `${L}.column.rate`, kind: 'money' },
                    { key: 'discount', labelKey: `${L}.column.discount`, kind: 'text' },
                    { key: 'taxable', labelKey: `${L}.column.taxable`, kind: 'money' },
                    { key: 'gstRate', labelKey: `${L}.column.gstRate`, kind: 'number' },
                    { key: 'tax', labelKey: `${L}.column.tax`, kind: 'money' },
                    { key: 'cess', labelKey: `${L}.column.cess`, kind: 'money' },
                    { key: 'rcm', labelKey: `${L}.column.rcm`, kind: 'enum' },
                    { key: 'itc', labelKey: `${L}.column.itc`, kind: 'enum' },
                    { key: 'total', labelKey: `${L}.column.total`, kind: 'money' },
                    ...(ext.columns ?? []),
                ],
                rows: lines.map((l) => ({
                    key: `l${l.lineNo}`,
                    cells: {
                        item: { value: l.itemId, display: l.itemName },
                        hsn: { value: l.hsnCode, display: null },
                        quantity: { value: l.quantity, display: null },
                        unit: { value: l.unit, display: null },
                        rate: { value: l.rate, display: null },
                        discount: { value: discountText(l), display: null },
                        taxable: { value: l.taxableAmount, display: null },
                        gstRate: { value: l.taxRate, display: null },
                        tax: {
                            value: (intra ? new Decimal(l.cgstAmount).plus(l.sgstAmount) : new Decimal(l.igstAmount)).toFixed(2),
                            display: null,
                        },
                        cess: { value: l.cessAmount, display: null },
                        rcm: { value: yesNo(l.reverseCharge), display: null },
                        itc: { value: l.itcEligibility, display: null },
                        total: { value: l.lineTotal, display: null },
                        ...(ext.cells?.get(l.lineNo) ?? {}),
                    },
                })),
            },
        ],
        totals: [
            { key: 'taxable', labelKey: `${L}.total.taxable`, value: header.taxableTotal },
            { key: 'cgst', labelKey: `${L}.total.cgst`, value: header.cgstTotal },
            ut ? { key: 'utgst', labelKey: `${L}.total.utgst`, value: header.sgstTotal } : { key: 'sgst', labelKey: `${L}.total.sgst`, value: header.sgstTotal },
            { key: 'igst', labelKey: `${L}.total.igst`, value: header.igstTotal },
            { key: 'cess', labelKey: `${L}.total.cess`, value: header.cessTotal },
            { key: 'rcmTax', labelKey: `${L}.total.rcmTax`, value: header.rcmTaxTotal },
            { key: 'itc', labelKey: `${L}.total.itc`, value: header.itcTotal },
            { key: 'costTax', labelKey: `${L}.total.costTax`, value: header.costTaxTotal },
            { key: 'roundOff', labelKey: `${L}.total.roundOff`, value: header.roundOff },
            { key: 'grandTotal', labelKey: `${L}.total.grandTotal`, value: header.grandTotal },
        ],
    };
}
/** D1: one adapter factory for every purchase type. */
export function makePurchaseReviewAdapter(type, spec, ops) {
    return {
        type: type,
        module: 'purchase',
        numbering: ops.numbering,
        async load(ctx, documentId, opts) {
            const header = await loadHeader(ctx, type, documentId, opts.lock);
            const lines = await repo.listLines(ctx.client, ctx.companyId, documentId);
            const [ledger] = header.purchaseLedgerId ? await mastersService.getPostingLedgers(ctx.client, ctx.companyId, [header.purchaseLedgerId]) : [];
            const attachments = await repo.listAttachments(ctx.client, ctx.companyId, [documentId]);
            const ext = ops.snapshotExtension ? await ops.snapshotExtension(ctx, header, lines) : {};
            // D5: the supplier bill number (raw, at most 40) is the queue description, else the notes.
            const description = header.supplierBillNumber?.slice(0, 40) || header.notes?.slice(0, 200) || null;
            return {
                status: header.status === 'draft' ? 'editable' : 'final',
                version: header.version,
                authorId: header.createdBy,
                snapshot: snapshotOf(type, header, lines, ledger?.name ?? null, attachments.length, ext),
                summary: {
                    description,
                    counterpartyName: header.supplierName.slice(0, 200),
                    documentDate: header.date,
                    amount: header.grandTotal,
                    documentNumber: header.number,
                },
            };
        },
        /**
         * D3: T-1402's validation in `post` mode, so a posted duplicate supplier bill and a missing supplier bill
         * number block a submit and an approval. An over-conversion stays a warning here (the posting path still
         * refuses it); warnings map 1:1 and make bulk approve skip the bill (Q-REV-09 A).
         */
        async validate(ctx, documentId) {
            const header = await loadHeader(ctx, type, documentId, false);
            const lines = await repo.listLines(ctx.client, ctx.companyId, documentId);
            const issues = await core.validate(ctx, spec, header, lines, 'post');
            const over = issues.blocking.filter((i) => i.code === 'PURCHASE_CONVERSION_EXCEEDS_REMAINING');
            const blocking = issues.blocking.filter((i) => i.code !== 'PURCHASE_CONVERSION_EXCEEDS_REMAINING');
            const params = (p) => (p ? { params: p } : {});
            return {
                blocking: blocking.map((i) => ({ reason: i.code, ...params(i.params) })),
                warnings: [...issues.warnings, ...over].map((w) => ({ code: w.code, ...params(w.params) })),
            };
        },
        /** No write, no allocation: the voucher is previewed without a number. */
        async toVoucher(ctx, documentId) {
            const header = await loadHeader(ctx, type, documentId, false);
            const lines = await repo.listLines(ctx.client, ctx.companyId, documentId);
            return core.previewOf(ctx, spec, header, lines, await core.loadEnvironment(ctx));
        },
        /**
         * D2: a bill gets no number here (validation has already run in the engine); an `on_submit` type
         * allocates, unless the document already has a number (a resubmit after a return).
         */
        async onSubmitted(ctx, documentId) {
            if (ops.numbering !== 'on_submit')
                return {};
            const header = await loadHeader(ctx, type, documentId, true);
            if (header.number)
                return { documentNumber: header.number };
            let financialYear;
            try {
                ({ financialYear } = await accountingService.assertDocumentDate(ctx, header.date));
            }
            catch (err) {
                if (!(err instanceof AppError))
                    throw err;
                throw new AppError('REVIEW_SUBMIT_BLOCKED', { reason: err.reason, ...(err.params ?? {}) }, { wraps: err, cause: err });
            }
            const assigned = await core.allocateNumber(ctx, spec, header, financialYear);
            await repo.updateHeader(ctx.client, ctx.companyId, documentId, { number: assigned.number, seriesKey: assigned.seriesKey, seriesSeq: String(assigned.seq), financialYearId: financialYear.id }, ctx.actor.userId);
            return { documentNumber: assigned.number };
        },
        /** D3: posts through the type's single posting path at the version just locked; the number is allocated there. */
        async onApproved(ctx, documentId) {
            const header = await loadHeader(ctx, type, documentId, true);
            await ops.post(ctx, documentId, { expectedVersion: header.version });
            const posted = await loadHeader(ctx, type, documentId, false);
            const [voucher] = posted.voucherId ? await accountingService.getVoucherRefs(ctx.client, ctx.companyId, [posted.voucherId]) : [];
            return {
                ...(posted.voucherId ? { voucherId: posted.voucherId } : {}),
                ...(voucher?.number ? { voucherNumber: voucher.number } : {}),
                ...(posted.number ? { documentNumber: posted.number } : {}),
            };
        },
        /** D3: an unnumbered document is discarded; a numbered one (an `on_submit` type) is voided and keeps its number. */
        async onDiscarded(ctx, documentId, opts) {
            const header = await loadHeader(ctx, type, documentId, true);
            core.assertState(header, 'draft', 'discarded');
            const lines = await repo.listLines(ctx.client, ctx.companyId, documentId);
            if (header.number === null) {
                await repo.markDiscarded(ctx.client, ctx.companyId, documentId, ctx.actor.userId);
                await core.audit(ctx, 'discarded', header, lines.length);
                return 'discarded';
            }
            const reason = opts.reason ?? CANCELLED_REASON;
            await repo.markVoided(ctx.client, ctx.companyId, documentId, ctx.actor.userId, reason);
            await core.audit(ctx, 'voided', header, lines.length, { reason });
            return 'voided';
        },
    };
}
const adapters = new Map();
/** Builds, registers with the engine and remembers the adapter of one purchase type. T-1404 and T-1405 call it for theirs. */
export function registerPurchaseReviewType(type, spec, ops) {
    const adapter = makePurchaseReviewAdapter(type, spec, ops);
    registerReviewAdapter(adapter);
    adapters.set(type, adapter);
    return adapter;
}
/** The registered adapter of a purchase type, or undefined when the type is not under review yet. */
export function purchaseReviewAdapterOf(type) {
    return adapters.get(type);
}
export const purchaseBillAdapter = registerPurchaseReviewType('purchase_bill', BILL_SPEC, { numbering: 'on_approve', post: postBill });
//# sourceMappingURL=purchase.review-adapter.js.map