import { Decimal } from 'decimal.js';
import * as repo from './accounting.repository.js';
import * as service from './accounting.service.js';
import { AppError } from '../../common/errors.js';
import * as mastersService from '../masters/masters.service.js';
import { registerReviewAdapter } from '../review/review.service.js';
/**
 * T-1002 D1/D7 — the first review adapter. The document is the accounting
 * DRAFT voucher itself (journal, payment, receipt or contra): `documentId` is
 * the voucher id and `documentVersion` is `vouchers.version`. A source-owned
 * voucher (statement rows, later sales and purchase) is not this document
 * type, so `load` reports it as not found. Numbered on approval (D2): a draft
 * cannot hold a number, and a journal is not handed to a third party first.
 *
 * Approval posts through `postDraftVoucher` (the one posting path), inside the
 * engine's transaction. Registered at module load, the same pattern as
 * `registerVoucherSource` (T-0803).
 */
const LABEL = 'review.manual_voucher';
const accountingCtx = (ctx) => ({ client: ctx.client, companyId: ctx.companyId, actor: ctx.actor });
async function loadVoucher(ctx, id, lock) {
    const row = await repo.findVoucher(ctx.client, ctx.companyId, id, lock);
    // Source-owned vouchers belong to their module; to the review engine they do not exist.
    if (!row || row.sourceType !== null)
        throw new AppError('REVIEW_DOCUMENT_NOT_FOUND');
    return row;
}
async function ledgerNames(ctx, ids) {
    const found = await mastersService.listReportLedgers(ctx.client, ctx.companyId, [...new Set(ids)]);
    return new Map(found.map((l) => [l.id, { name: l.name, groupName: l.groupName }]));
}
/** The largest non-cash/bank line of a payment or receipt names who was paid or who paid. */
async function counterpartyOf(ctx, type, lines, names) {
    if (type !== 'payment' && type !== 'receipt')
        return null;
    const posting = await mastersService.getPostingLedgers(ctx.client, ctx.companyId, [...new Set(lines.map((l) => l.ledgerId))]);
    const cashBank = new Set(posting.filter((l) => l.isCashOrBank).map((l) => l.id));
    let best = null;
    for (const l of lines) {
        if (cashBank.has(l.ledgerId))
            continue;
        const amount = new Decimal(l.debit).plus(l.credit);
        if (!best || amount.greaterThan(best.amount))
            best = { id: l.ledgerId, amount };
    }
    const name = best ? names.get(best.id)?.name : undefined;
    return name ? name.slice(0, 200) : null;
}
function totalsOf(lines) {
    return {
        debit: lines.reduce((s, l) => s.plus(l.debit), new Decimal(0)),
        credit: lines.reduce((s, l) => s.plus(l.credit), new Decimal(0)),
    };
}
function snapshotOf(row, lines, names) {
    const t = totalsOf(lines);
    return {
        schemaVersion: 1,
        fields: [
            { key: 'type', labelKey: `${LABEL}.field.type`, kind: 'enum', value: row.type, display: null },
            { key: 'number', labelKey: `${LABEL}.field.number`, kind: 'text', value: row.number, display: null },
            { key: 'date', labelKey: `${LABEL}.field.date`, kind: 'date', value: row.date, display: null },
            { key: 'narration', labelKey: `${LABEL}.field.narration`, kind: 'text', value: row.narration, display: null },
            { key: 'reference', labelKey: `${LABEL}.field.reference`, kind: 'text', value: row.reference, display: null },
            { key: 'referenceDate', labelKey: `${LABEL}.field.referenceDate`, kind: 'date', value: row.referenceDate, display: null },
        ],
        tables: [
            {
                key: 'lines',
                labelKey: `${LABEL}.table.lines`,
                columns: [
                    { key: 'ledger', labelKey: `${LABEL}.column.ledger`, kind: 'ref' },
                    { key: 'debit', labelKey: `${LABEL}.column.debit`, kind: 'money' },
                    { key: 'credit', labelKey: `${LABEL}.column.credit`, kind: 'money' },
                    { key: 'narration', labelKey: `${LABEL}.column.narration`, kind: 'text' },
                ],
                rows: lines.map((l) => ({
                    key: `l${l.lineNo}`,
                    cells: {
                        ledger: { value: l.ledgerId, display: names.get(l.ledgerId)?.name ?? null },
                        debit: { value: l.debit, display: null },
                        credit: { value: l.credit, display: null },
                        narration: { value: l.narration, display: null },
                    },
                })),
            },
        ],
        totals: [
            { key: 'debit', labelKey: `${LABEL}.total.debit`, value: t.debit.toFixed(2) },
            { key: 'credit', labelKey: `${LABEL}.total.credit`, value: t.credit.toFixed(2) },
        ],
    };
}
function inputOf(row, lines) {
    return {
        type: row.type,
        date: row.date,
        narration: row.narration,
        reference: row.reference,
        referenceDate: row.referenceDate,
        lines: lines.map((l) => ({
            ledgerId: l.ledgerId,
            debit: l.debit,
            credit: l.credit,
            narration: l.narration,
            projectId: l.projectId,
            costCentreId: l.costCentreId,
        })),
    };
}
export const manualVoucherAdapter = {
    type: 'manual_voucher',
    module: 'accounting',
    numbering: 'on_approve',
    async load(ctx, documentId, opts) {
        const row = await loadVoucher(ctx, documentId, opts.lock);
        const lines = await repo.listCurrentLines(ctx.client, ctx.companyId, documentId);
        const names = await ledgerNames(ctx, lines.map((l) => l.ledgerId));
        const total = totalsOf(lines);
        const description = (row.narration ?? row.reference)?.slice(0, 200) ?? null;
        return {
            status: row.status === 'draft' ? 'editable' : 'final',
            version: row.version,
            authorId: row.createdBy,
            snapshot: snapshotOf(row, lines, names),
            summary: {
                description: description && description.length > 0 ? description : null,
                counterpartyName: await counterpartyOf(ctx, row.type, lines, names),
                documentDate: row.date,
                amount: total.debit.toFixed(2),
                documentNumber: row.number,
            },
        };
    },
    async validate(ctx, documentId) {
        const row = await loadVoucher(ctx, documentId, false);
        const lines = await repo.listCurrentLines(ctx.client, ctx.companyId, documentId);
        try {
            const { warnings } = await service.validateVoucher(accountingCtx(ctx), inputOf(row, lines));
            return { blocking: [], warnings: warnings.map((w) => ({ code: w.code, ...(w.params ? { params: w.params } : {}) })) };
        }
        catch (err) {
            if (!(err instanceof AppError))
                throw err;
            return { blocking: [{ reason: err.reason, ...(err.params ? { params: err.params } : {}) }], warnings: [] };
        }
    },
    async toVoucher(ctx, documentId) {
        const row = await loadVoucher(ctx, documentId, false);
        const lines = await repo.listCurrentLines(ctx.client, ctx.companyId, documentId);
        const names = await ledgerNames(ctx, lines.map((l) => l.ledgerId));
        const t = totalsOf(lines);
        return {
            type: row.type,
            date: row.date,
            narration: row.narration,
            lines: lines.map((l) => ({
                ledgerId: l.ledgerId,
                ledgerName: names.get(l.ledgerId)?.name ?? '',
                groupName: names.get(l.ledgerId)?.groupName ?? '',
                debit: l.debit,
                credit: l.credit,
                narration: l.narration,
            })),
            totalDebit: t.debit.toFixed(2),
            totalCredit: t.credit.toFixed(2),
            balanced: t.debit.equals(t.credit),
        };
    },
    async onApproved(ctx, documentId, opts) {
        const row = await loadVoucher(ctx, documentId, true);
        const posted = await service.postDraftVoucher(accountingCtx(ctx), documentId, { expectedVersion: row.version, approvedBy: opts.approvedBy });
        return { voucherId: posted.id, ...(posted.number ? { voucherNumber: posted.number, documentNumber: posted.number } : {}) };
    },
    async onDiscarded(ctx, documentId) {
        const row = await loadVoucher(ctx, documentId, true);
        await service.discardDraftVoucher(accountingCtx(ctx), documentId, row.version);
        return 'discarded';
    },
};
registerReviewAdapter(manualVoucherAdapter);
//# sourceMappingURL=accounting.review-adapter.js.map