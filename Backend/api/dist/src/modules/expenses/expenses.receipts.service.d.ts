import { type ExpenseReceiptListQuery, type ExpenseReceiptListResponse, type ExpenseReceiptView } from '@books/shared';
import type { Readable } from 'node:stream';
import * as repo from './expenses.receipts.repository.js';
import type { ExpensesCtx } from './expenses.types.js';
/**
 * Who sees which receipts in the inbox (Q-EXP-12, big decision, built-on-recommendation A).
 *  - `'company'` (LIVE): every `expenses.view` holder sees every live receipt of the company, linked or not.
 *  - `'uploader'`: an unlinked receipt is visible to its uploader only; a linked one follows the expense
 *    (the T-1505 interim rule, Q-EXP-12 B).
 * Changing this one constant switches the list, detail, content, retry, unlink, remove and duplicate details.
 */
export declare const RECEIPT_INBOX_VISIBILITY: 'company' | 'uploader';
/** The row filter for the live rule: `null` = no filter (company-wide). */
export declare function receiptVisibilityScope(ctx: ExpensesCtx): repo.Visibility | null;
/** The client's name without path segments or control characters, at most 200 characters; falls back to `receipt.<ext>`. */
export declare function safeFileName(raw: string, extension: string): string;
export interface UploadFileInput {
    filename: string;
    stream: Readable;
    isTruncated: () => boolean;
}
export interface UploadOutcome {
    receipt: ExpenseReceiptView;
    storageKey: string;
}
/** D1: store, sniff, fingerprint, optionally link, insert `queued`, queue the job after commit. */
export declare function upload(ctx: ExpensesCtx, file: UploadFileInput, expenseId: string | null): Promise<UploadOutcome>;
/** The upload succeeded but the request then failed (the transaction rolls back): remove the file, best effort. */
export declare function abandonUpload(storageKey: string, log?: (message: string) => void): Promise<void>;
export declare function list(ctx: ExpensesCtx, query: ExpenseReceiptListQuery): Promise<ExpenseReceiptListResponse>;
export declare function get(ctx: ExpensesCtx, id: string): Promise<ExpenseReceiptView>;
/** For the content route: the live, visible receipt. */
export declare function getForContent(ctx: ExpensesCtx, id: string): Promise<repo.ReceiptFull>;
/** D10: only a failed receipt; back to `queued`, a new round, queued after commit. */
export declare function retry(ctx: ExpensesCtx, id: string): Promise<ExpenseReceiptView>;
/** D8: unlink while the expense is a draft; evidence, not content, so no version bump. */
export declare function unlink(ctx: ExpensesCtx, id: string): Promise<ExpenseReceiptView>;
/**
 * D8: soft delete by the uploader or an `expenses.approve` holder, only while unlinked or linked to a draft.
 * The file stays on disk (no purge until Q-PROC-05 is answered).
 */
export declare function remove(ctx: ExpensesCtx, id: string): Promise<void>;
