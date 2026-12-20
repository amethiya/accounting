import { columnMapping as columnMappingSchema, toFieldIssue, } from '@books/shared';
import { Decimal } from 'decimal.js';
import { randomUUID } from 'node:crypto';
import { basename, extname } from 'node:path';
import { fileTooLarge } from './statement.errors.js';
import { STATEMENT_MODULE, STATEMENT_VOUCHER_SOURCE } from './statement.posting.service.js';
import { uploadStatementFields } from './statement.schema.js';
import * as txnsRepo from './statement.txns.repository.js';
import { sourceKindFor, STATEMENT_UPLOAD_ENTITY, } from './statement.types.js';
import * as uploadsRepo from './statement.uploads.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { STATEMENT_MAX_FILE_BYTES } from '../../config/constants.js';
import { parseStatementQueue } from '../../jobs/queues.js';
import { FileTooLargeError, removeStorageKey, writeStreamToStorage } from '../../lib/file-storage.js';
import { registerVoucherSource } from '../accounting/accounting.service.js';
import { recordOn } from '../audit/audit.service.js';
import * as mastersService from '../masters/masters.service.js';
/**
 * Upload, retry, discard, mapping submission and upload reads (T-0402). All
 * business rules live here; repositories only touch the database, and the
 * parser is never called from here — only the worker calls it (HANDOFF §9.15).
 * Masters is reached only through `mastersService` (HANDOFF §9.12).
 */
const JOB_NAME = 'parse-statement';
// D4 (T-0803): from now on only this module may void a voucher whose source is `statement_txn`
// (it calls `voidVoucher` with `viaSourceModule`). The accounting routes refuse it with
// ACCOUNTING_VOUCHER_OWNED_BY_SOURCE. Registered at module load, before any request is served.
registerVoucherSource(STATEMENT_VOUCHER_SOURCE, { ownerModule: STATEMENT_MODULE });
// ------------------------------------------------------------------ helpers
function passwordPdfOnly() {
    return new AppError('STATEMENT_PASSWORD_PDF_ONLY', undefined, { fieldIssues: { password: [{ code: 'NOT_ALLOWED' }] } });
}
function auditUpload(client, companyId, actor, action, uploadId, summary) {
    // `recordOn(client, ...)`, transaction-bound — the entry commits or rolls
    // back with the change it describes. The connection-opening writer variant is
    // never used here (it cannot see this transaction's uncommitted writes).
    return recordOn(client, {
        action,
        scopeType: 'company',
        scopeId: companyId,
        companyId,
        entityType: STATEMENT_UPLOAD_ENTITY,
        entityId: uploadId,
        summary,
    }, actor);
}
function jobIdFor(uploadId, retryRound) {
    return `upload:${uploadId}:${retryRound}`;
}
function toResponse(row, rememberedMapping) {
    return {
        id: row.id,
        bankAccountId: row.bankAccountId,
        bankAccountName: row.bankAccountName,
        originalFilename: row.originalFilename,
        fileSizeBytes: row.fileSizeBytes,
        fileType: row.fileType,
        status: row.status,
        mappingRequest: row.mappingRequest,
        columnMapping: row.columnMapping,
        columnMappingOrigin: row.columnMappingOrigin,
        ...(rememberedMapping !== undefined ? { rememberedMapping } : {}),
        failureCode: row.failureCode,
        failureMessage: row.failureMessage,
        attempts: row.attempts,
        bankDetected: row.bankDetected,
        parserUsed: row.parserUsed,
        pageCount: row.pageCount,
        accountNumberDetected: row.accountNumberDetected,
        periodFrom: row.periodFrom,
        periodTo: row.periodTo,
        openingBalance: row.openingBalance,
        closingBalance: row.closingBalance,
        warnings: row.warnings,
        balanceCheck: row.balanceCheck,
        balanceMismatchCount: row.balanceMismatchCount,
        rowCount: row.rowCount,
        lowConfidenceCount: row.lowConfidenceCount,
        duplicateCount: row.duplicateCount,
        assignedCount: row.assignedCount,
        unassignedCount: row.unassignedCount,
        uploadedBy: { id: row.uploadedById, name: row.uploadedByName },
        createdAt: row.createdAt,
        parsedAt: row.parsedAt,
        discardedAt: row.discardedAt,
    };
}
async function requireUpload(client, companyId, id) {
    const row = await uploadsRepo.findUploadById(client, companyId, id);
    if (!row)
        throw new AppError('STATEMENT_UPLOAD_NOT_FOUND');
    return row;
}
/** Reads and VALIDATES a stored mapping; a row that no longer parses is treated as absent. */
async function readRememberedMapping(client, companyId, bankAccountId, fileType) {
    const kind = sourceKindFor(fileType);
    if (kind === null)
        return null;
    const stored = await uploadsRepo.findColumnMapping(client, companyId, bankAccountId, kind);
    if (!stored)
        return null;
    const parsed = columnMappingSchema.safeParse(stored.mapping);
    return parsed.success ? parsed.data : null;
}
async function enqueue(data, retryRound) {
    const jobId = jobIdFor(data.uploadId, retryRound);
    await parseStatementQueue.add(JOB_NAME, data, { jobId });
    return jobId;
}
// -------------------------------------------------------------------- reads
const UPLOAD_SORT = { createdAt: 'created_at', periodFrom: 'period_from' };
export async function listUploads(client, companyId, query) {
    let sortColumn = 'created_at';
    let sortDir = 'desc';
    if (query.sort) {
        const [field, dir] = query.sort.split(':');
        const column = field ? UPLOAD_SORT[field] : undefined;
        if (!column || (dir !== 'asc' && dir !== 'desc')) {
            throw new AppError('REQUEST_SORT_FIELD_INVALID', { field: query.sort, allowed: Object.keys(UPLOAD_SORT).join(', ') }, { fieldIssues: { sort: [{ code: 'OPTION_INVALID' }] } });
        }
        sortColumn = column;
        sortDir = dir;
    }
    const { rows, total } = await uploadsRepo.listUploads(client, {
        companyId,
        status: query.status,
        page: query.page,
        pageSize: query.pageSize,
        sortColumn,
        sortDir,
        ...(query.bankAccountId !== undefined ? { bankAccountId: query.bankAccountId } : {}),
        ...(query.search !== undefined ? { search: query.search } : {}),
    });
    return {
        data: rows.map((row) => toResponse(row)),
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    };
}
/** The polling endpoint (M2-D8). Also returns the remembered mapping so the mapping form can prefill. */
export async function getUpload(client, companyId, id) {
    const row = await requireUpload(client, companyId, id);
    const remembered = await readRememberedMapping(client, companyId, row.bankAccountId, row.fileType);
    return toResponse(row, remembered);
}
const EXTENSION_TYPES = {
    '.pdf': 'pdf',
    '.xlsx': 'xlsx',
    '.xls': 'xls',
    '.csv': 'csv',
};
const XLS_SIGNATURE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const ZIP_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
/** The five bytes cp1252 leaves undefined. */
const CP1252_UNDEFINED = new Set([0x81, 0x8d, 0x8f, 0x90, 0x9d]);
function looksLikeCsv(head) {
    if (head.includes(0))
        return false;
    try {
        // `stream: true` tolerates a multi-byte character cut off at the 8 KB boundary.
        new TextDecoder('utf-8', { fatal: true }).decode(head, { stream: true });
        return true;
    }
    catch {
        return !head.some((byte) => CP1252_UNDEFINED.has(byte));
    }
}
/** The extension and the content must agree (T-0402 *Accepted file types*). */
function contentMatches(type, head) {
    switch (type) {
        case 'pdf':
            return head.subarray(0, 1024).includes('%PDF-');
        case 'xlsx':
            return head.subarray(0, 4).equals(ZIP_SIGNATURE);
        case 'xls':
            return head.subarray(0, 8).equals(XLS_SIGNATURE);
        case 'csv':
            return looksLikeCsv(head);
    }
}
function displayFilename(raw, type) {
    // Basename only; display only, never used as a path.
    const cleaned = basename(raw.replace(/\\/g, '/')).replace(/\p{Cc}/gu, '').trim();
    const name = cleaned === '' ? `statement.${type}` : cleaned;
    return name.length > 255 ? name.slice(0, 255) : name;
}
function formatDdMmYyyy(iso) {
    const date = new Date(iso);
    const dd = String(date.getUTCDate()).padStart(2, '0');
    const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
    return `${dd}-${mm}-${date.getUTCFullYear()}`;
}
function isFileTooLarge(error) {
    return (error instanceof FileTooLargeError ||
        (typeof error === 'object' && error !== null && error.code === 'FST_REQ_FILE_TOO_LARGE'));
}
/**
 * The upload succeeded inside the service but the request then failed (for
 * example a stray multipart part after the file): the request transaction
 * rolls back, so remove the stored file and the queued job with it.
 */
export async function abandonUpload(outcome) {
    await removeStorageKey(outcome.fileKey).catch(() => undefined);
    await parseStatementQueue.remove(outcome.accepted.jobId).catch(() => undefined);
}
export async function uploadStatement(client, companyId, actor, rawFields, file) {
    if (!actor.userId) {
        throw new AppError('AUTH_REQUIRED');
    }
    const userId = actor.userId;
    // 1. Validate the fields. An empty password field is "no password".
    const candidate = { ...rawFields };
    if (candidate['password'] === '')
        delete candidate['password'];
    const parsedFields = uploadStatementFields.safeParse(candidate);
    if (!parsedFields.success) {
        const fieldIssues = {};
        for (const issue of parsedFields.error.issues) {
            const key = issue.path.join('.') || 'bankAccountId';
            fieldIssues[key] = [...(fieldIssues[key] ?? []), toFieldIssue(issue)];
        }
        throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues });
    }
    const fields = parsedFields.data;
    // Extension → type. Checked before any byte is written (the content check follows the write).
    const fileType = EXTENSION_TYPES[extname(file.filename).toLowerCase()];
    if (!fileType)
        throw new AppError('STATEMENT_UPLOAD_FILE_TYPE_UNSUPPORTED', undefined, { fieldIssues: { file: [{ code: 'FILE_TYPE_UNSUPPORTED' }] } });
    if (fields.password !== undefined && fileType !== 'pdf') {
        throw passwordPdfOnly();
    }
    // 2. The bank account must be found (RLS hides a cross-company id) and active.
    const bankAccount = await mastersService.getBankAccount(client, companyId, fields.bankAccountId);
    if (bankAccount.status !== 'active') {
        throw new AppError('STATEMENT_BANK_ACCOUNT_INACTIVE', undefined, { fieldIssues: { bankAccountId: [{ code: 'INACTIVE' }] } });
    }
    // 3. Stream to `<key>.part`, hashing as it goes; rename on success.
    const uploadId = randomUUID();
    const fileKey = `statements/${companyId}/${uploadId}.${fileType}`;
    let stored;
    try {
        stored = await writeStreamToStorage(fileKey, file.stream, { maxBytes: STATEMENT_MAX_FILE_BYTES });
    }
    catch (error) {
        if (isFileTooLarge(error))
            throw fileTooLarge();
        throw error;
    }
    const truncated = file.isTruncated();
    try {
        if (truncated)
            throw fileTooLarge();
        if (stored.sizeBytes === 0) {
            throw new AppError('STATEMENT_UPLOAD_FILE_EMPTY', undefined, { fieldIssues: { file: [{ code: 'FILE_EMPTY' }] } });
        }
        // 4. The content must match the extension.
        if (!contentMatches(fileType, stored.head)) {
            throw new AppError('STATEMENT_UPLOAD_FILE_CONTENT_MISMATCH', { fileType }, { fieldIssues: { file: [{ code: 'FILE_CONTENT_MISMATCH', params: { fileType } }] } });
        }
        // 5. Insert. A live upload of the same bytes for this bank account is a 409 (M2-D10a).
        const existing = await uploadsRepo.findLiveUploadBySha(client, companyId, bankAccount.id, stored.sha256);
        if (existing) {
            throw new AppError('STATEMENT_UPLOAD_ALREADY_UPLOADED', { uploadedOn: formatDdMmYyyy(existing.createdAt) }, { fieldIssues: { file: [{ code: 'ALREADY_EXISTS' }] } });
        }
        try {
            await uploadsRepo.insertUpload(client, {
                id: uploadId,
                companyId,
                bankAccountId: bankAccount.id,
                fileKey,
                originalFilename: displayFilename(file.filename, fileType),
                fileSizeBytes: stored.sizeBytes,
                fileSha256: stored.sha256,
                fileType,
                uploadedBy: userId,
            });
        }
        catch (error) {
            if (typeof error === 'object' && error !== null && error.code === '23505') {
                throw new AppError('STATEMENT_UPLOAD_ALREADY_UPLOADED', undefined, { fieldIssues: { file: [{ code: 'ALREADY_EXISTS' }] } });
            }
            throw error;
        }
        // 6. Audit.
        await auditUpload(client, companyId, actor, AUDIT_ACTIONS.STATEMENT_UPLOADED, uploadId, {
            bankAccountId: bankAccount.id,
            originalFilename: displayFilename(file.filename, fileType),
            fileSizeBytes: stored.sizeBytes,
            sha256: stored.sha256,
        });
        // 7. Enqueue. The password rides in the job payload only (M2-D11).
        const jobId = await enqueue({
            uploadId,
            companyId,
            uploadedBy: userId,
            fileKey,
            fileType,
            bankHint: bankAccount.ifsc.slice(0, 4) || null,
            ...(fields.password !== undefined ? { password: fields.password } : {}),
        }, 0);
        // 8. The caller replies 202.
        return { accepted: { jobId, upload: toResponse(await requireUpload(client, companyId, uploadId)) }, fileKey };
    }
    catch (error) {
        // Anything after the write removes the stored file before rethrowing.
        await removeStorageKey(fileKey).catch(() => undefined);
        throw error;
    }
}
// -------------------------------------------------------------------- retry
export async function retryUpload(client, companyId, actor, id, body) {
    const locked = await uploadsRepo.lockUpload(client, companyId, id);
    if (!locked)
        throw new AppError('STATEMENT_UPLOAD_NOT_FOUND');
    if (locked.status !== 'failed') {
        throw new AppError('STATEMENT_UPLOAD_NOT_FAILED');
    }
    const upload = await requireUpload(client, companyId, id);
    if (body.password !== undefined && upload.fileType !== 'pdf') {
        throw passwordPdfOnly();
    }
    const bankAccount = await mastersService.getBankAccount(client, companyId, upload.bankAccountId);
    const retryRound = await uploadsRepo.requeueUpload(client, companyId, id);
    await auditUpload(client, companyId, actor, AUDIT_ACTIONS.STATEMENT_UPLOAD_RETRIED, id, { retryRound });
    const jobId = await enqueue({
        uploadId: id,
        companyId,
        uploadedBy: actor.userId ?? upload.uploadedById,
        fileKey: upload.fileKey,
        fileType: upload.fileType,
        bankHint: bankAccount.ifsc.slice(0, 4) || null,
        ...(body.password !== undefined ? { password: body.password } : {}),
    }, retryRound);
    return { jobId, upload: toResponse(await requireUpload(client, companyId, id)) };
}
// ------------------------------------------------------------------ mapping
export async function submitColumnMapping(client, companyId, actor, id, body) {
    if (!actor.userId) {
        throw new AppError('AUTH_REQUIRED');
    }
    const locked = await uploadsRepo.lockUpload(client, companyId, id);
    if (!locked)
        throw new AppError('STATEMENT_UPLOAD_NOT_FOUND');
    if (locked.status !== 'needs_mapping') {
        throw new AppError('STATEMENT_UPLOAD_NOT_AWAITING_MAPPING');
    }
    const upload = await requireUpload(client, companyId, id);
    const sourceKind = sourceKindFor(upload.fileType);
    if (sourceKind === null) {
        throw new AppError('STATEMENT_MAPPING_SPREADSHEET_ONLY');
    }
    const bankAccount = await mastersService.getBankAccount(client, companyId, upload.bankAccountId);
    // The bank account and source kind come from the UPLOAD, never from the client.
    await uploadsRepo.setUserColumnMapping(client, companyId, id, body.mapping);
    if (body.remember) {
        await uploadsRepo.upsertColumnMapping(client, {
            companyId,
            bankAccountId: upload.bankAccountId,
            sourceKind,
            mapping: body.mapping,
            userId: actor.userId,
        });
    }
    const retryRound = await uploadsRepo.requeueUpload(client, companyId, id);
    await auditUpload(client, companyId, actor, AUDIT_ACTIONS.STATEMENT_COLUMN_MAPPING_SUBMITTED, id, {
        sourceKind,
        remember: body.remember,
        // Header labels only — no statement data.
        mapping: body.mapping,
    });
    const jobId = await enqueue({
        uploadId: id,
        companyId,
        uploadedBy: actor.userId,
        fileKey: upload.fileKey,
        fileType: upload.fileType,
        columnMapping: body.mapping,
        mappingOrigin: 'user',
        bankHint: bankAccount.ifsc.slice(0, 4) || null,
    }, retryRound);
    return { jobId, upload: toResponse(await requireUpload(client, companyId, id)) };
}
// ------------------------------------------------------------------ discard
export async function discardUpload(client, companyId, actor, id) {
    if (!actor.userId) {
        throw new AppError('AUTH_REQUIRED');
    }
    const locked = await uploadsRepo.lockUpload(client, companyId, id);
    if (!locked)
        throw new AppError('STATEMENT_UPLOAD_NOT_FOUND');
    if (locked.status === 'queued' || locked.status === 'processing') {
        throw new AppError('STATEMENT_UPLOAD_PROCESSING');
    }
    if (locked.status === 'discarded') {
        throw new AppError('STATEMENT_UPLOAD_DISCARDED');
    }
    const posted = await txnsRepo.countPostedForUpload(client, companyId, id);
    if (posted > 0) {
        throw new AppError('STATEMENT_UPLOAD_HAS_POSTED', { count: posted });
    }
    const assigned = await txnsRepo.countAssignedForUpload(client, companyId, id);
    if (assigned > 0) {
        throw new AppError('STATEMENT_UPLOAD_HAS_ASSIGNED_TXNS', { count: assigned });
    }
    await uploadsRepo.markDiscarded(client, companyId, id, actor.userId);
    const clearedDuplicates = await txnsRepo.clearDuplicatesPointingInto(client, companyId, id);
    await auditUpload(client, companyId, actor, AUDIT_ACTIONS.STATEMENT_UPLOAD_DISCARDED, id, { clearedDuplicates });
    return toResponse(await requireUpload(client, companyId, id));
}
function toReconLine(r) {
    const amount = new Decimal(r.credit ?? '0').minus(r.debit ?? '0').toFixed(2);
    return {
        txnId: r.txnId,
        bankAccountId: r.bankAccountId,
        date: r.date,
        narration: r.narration,
        reference: r.reference,
        amount,
        runningBalance: r.runningBalance === null ? null : new Decimal(r.runningBalance).toFixed(2),
        uploadId: r.uploadId,
        seq: r.seq,
        channel: r.channel,
        voucherId: r.voucherId,
    };
}
/**
 * T-1607 D2: the visible, non-duplicate lines of a bank account, for reconciliation. Read-only, company-filtered.
 * `txnIds` restricts to those lines (a hidden or duplicate id is simply absent); `lock` takes row locks (`FOR UPDATE`),
 * which serialises with statement posting, so a line cannot be posted and matched at the same moment.
 */
export async function listTxnsForReconciliation(client, companyId, bankAccountId, opts = {}) {
    if (opts.txnIds && opts.txnIds.length === 0)
        return [];
    return (await txnsRepo.listReconTxns(client, companyId, bankAccountId, opts)).map(toReconLine);
}
/** T-1607 D2: the bank's closing balance as of a date (running balance of the last visible line), or null. */
export async function getStatementClosing(client, companyId, bankAccountId, asOf) {
    const balance = await txnsRepo.findClosingBalance(client, companyId, bankAccountId, asOf);
    return balance === null ? null : new Decimal(balance).toFixed(2);
}
/** T-1607: the date of the latest visible line per bank account. */
export async function getLatestStatementDates(client, companyId, bankAccountIds) {
    return txnsRepo.findLatestTxnDate(client, companyId, bankAccountIds);
}
/** T-1607 D9: one visible, non-duplicate line by id, whatever its bank account; `lock` takes the row lock (serialises with statement posting). */
export async function getTxnForReconciliation(client, companyId, txnId, lock = false) {
    const rows = await txnsRepo.listReconTxns(client, companyId, null, { txnIds: [txnId], lock });
    return rows[0] ? toReconLine(rows[0]) : null;
}
//# sourceMappingURL=statement.service.js.map