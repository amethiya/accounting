import { Decimal } from 'decimal.js';
import * as docRepo from './inventory.documents.repository.js';
import { audit, discardDocument, draftWarnings, loadDoc, lockHeader, postDocument, validateDocument, } from './inventory.documents.service.js';
import { withInventoryErrors } from './inventory.errors.js';
import * as repo from './inventory.repository.js';
import { AppError } from '../../common/errors.js';
import * as mastersService from '../masters/masters.service.js';
import * as reviewService from '../review/review.service.js';
/**
 * T-1204: stock transfers (create, edit, discard, read). Posting and voiding are the shared
 * `postDocument` / `voidDocument`. Nothing here writes the stock ledger.
 */
const TYPE = 'stock_transfer';
const fixed4 = (v) => new Decimal(v).toFixed(4);
function docOf(body) {
    return {
        type: TYPE,
        date: body.date,
        narration: body.narration?.length ? body.narration : null,
        fromGodownId: body.fromGodownId,
        toGodownId: body.toGodownId,
        lines: body.lines.map((l) => ({ itemId: l.itemId, quantity: fixed4(l.quantity), narration: l.narration?.length ? l.narration : null })),
    };
}
// ------------------------------------------------------------------- views
async function summaries(ctx, headers) {
    // T-1205 D5/T-1204 D10: one batched lookup per page.
    const reviewHeads = await reviewService.getReviewHeads(ctx.client, ctx.companyId, TYPE, headers.map((h) => h.id));
    const names = await docRepo.listUserNames(ctx.client, headers.map((h) => h.createdBy));
    const godowns = new Map((await repo.findGodownsByIds(ctx.client, ctx.companyId, headers.flatMap((h) => [h.fromGodownId, h.toGodownId].filter((g) => g !== null)))).map((g) => [g.id, { id: g.id, name: g.name }]));
    return headers.map((h) => ({
        id: h.id,
        type: TYPE,
        number: h.number,
        date: h.date,
        status: h.status,
        narration: h.narration,
        lineCount: h.lineCount,
        ...(godowns.get(h.fromGodownId ?? '') ? { fromGodown: godowns.get(h.fromGodownId ?? '') } : {}),
        ...(godowns.get(h.toGodownId ?? '') ? { toGodown: godowns.get(h.toGodownId ?? '') } : {}),
        createdBy: { id: h.createdBy, name: names.get(h.createdBy) ?? '' },
        createdAt: h.createdAt,
        postedAt: h.postedAt,
        review: reviewHeads.get(h.id) ?? null,
    }));
}
async function detailOf(ctx, header, doc, valuesVisible) {
    const [summary] = await summaries(ctx, [{ ...header, lineCount: doc.lines.length }]);
    const items = new Map((await mastersService.getStockItems(ctx.client, ctx.companyId, doc.lines.map((l) => l.itemId))).map((i) => [i.id, i]));
    return {
        ...summary,
        version: header.version,
        lines: doc.lines.map((l, i) => {
            const item = items.get(l.itemId);
            return {
                lineNo: i + 1,
                item: { id: l.itemId, name: item?.name ?? '', code: item?.code ?? null, unit: item?.unit ?? '' },
                quantity: l.quantity,
                narration: l.narration,
            };
        }),
        warnings: await draftWarnings(ctx, header, doc),
        voidReason: header.voidReason,
        valuesVisible,
    };
}
async function viewOf(ctx, id, valuesVisible, warnings) {
    const header = await docRepo.findHeader(ctx.client, ctx.companyId, TYPE, id);
    if (!header)
        throw new AppError('INVENTORY_DOCUMENT_NOT_FOUND');
    const doc = (await loadDoc(ctx, header));
    const transfer = await detailOf(ctx, header, doc, valuesVisible);
    return { transfer, warnings: warnings ?? transfer.warnings };
}
export async function listTransfers(ctx, query) {
    const { rows, total } = await docRepo.listHeaders(ctx.client, ctx.companyId, TYPE, query);
    return {
        data: await summaries(ctx, rows),
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    };
}
export async function getTransfer(ctx, id, valuesVisible) {
    return (await viewOf(ctx, id, valuesVisible)).transfer;
}
// ------------------------------------------------------------------ writes
async function insertLines(ctx, id, doc) {
    await docRepo.insertTransferLines(ctx.client, ctx.companyId, id, doc.lines.map((l) => ({ itemId: l.itemId, quantity: l.quantity, narration: l.narration })));
}
/** D1/D5: always saved as a draft; with `post` the shared posting path runs right after (the controller has passed the gates). */
export async function createTransfer(ctx, body, opts) {
    const doc = docOf(body);
    await validateDocument(ctx, doc);
    const id = await withInventoryErrors(async () => {
        const newId = await docRepo.insertTransferHeader(ctx.client, ctx.companyId, {
            date: doc.date,
            fromGodownId: doc.fromGodownId,
            toGodownId: doc.toGodownId,
            narration: doc.narration,
            createdBy: ctx.actor.userId,
        });
        await insertLines(ctx, newId, doc);
        return newId;
    });
    await audit(ctx, TYPE, 'created', id, { date: doc.date, lineCount: doc.lines.length });
    if (body.post) {
        const posted = await postDocument(ctx, TYPE, id, { expectedVersion: 1 });
        return viewOf(ctx, id, opts.valuesVisible, posted.warnings);
    }
    return viewOf(ctx, id, opts.valuesVisible);
}
/** D8: replaces the header fields and all lines of a draft. */
export async function updateTransfer(ctx, id, body, opts) {
    const header = await lockHeader(ctx, TYPE, id, { status: 'draft', expectedVersion: body.expectedVersion, action: 'edited' });
    const doc = docOf(body);
    await validateDocument(ctx, doc, id);
    await withInventoryErrors(async () => {
        await docRepo.deleteLines(ctx.client, ctx.companyId, TYPE, id);
        await insertLines(ctx, id, doc);
        await docRepo.updateDraftHeader(ctx.client, ctx.companyId, TYPE, id, {
            date: doc.date,
            narration: doc.narration,
            fromGodownId: doc.fromGodownId,
            toGodownId: doc.toGodownId,
            updatedBy: ctx.actor.userId,
        });
    });
    await audit(ctx, TYPE, 'updated', id, { date: doc.date, lineCount: doc.lines.length, previousDate: header.date });
    return viewOf(ctx, id, opts.valuesVisible);
}
export async function postTransfer(ctx, id, opts) {
    const posted = await postDocument(ctx, TYPE, id, {
        expectedVersion: opts.expectedVersion,
        ...(opts.approvedBy ? { approvedBy: opts.approvedBy } : {}),
    });
    return viewOf(ctx, id, opts.valuesVisible, posted.warnings);
}
export async function discardTransfer(ctx, id, expectedVersion, opts) {
    await discardDocument(ctx, TYPE, id, expectedVersion);
    return { transfer: (await viewOf(ctx, id, opts.valuesVisible)).transfer };
}
export async function viewTransfer(ctx, id, valuesVisible, warnings) {
    return viewOf(ctx, id, valuesVisible, warnings);
}
//# sourceMappingURL=inventory.transfers.service.js.map