import type { PurchaseAttachmentView } from '@books/shared';
import type { Readable } from 'node:stream';
import * as repo from './purchase.attachments.repository.js';
import type { PurchaseCtx } from './purchase.types.js';
/**
 * T-1406: attachments of a purchase document (the supplier's bill image or PDF). Evidence, not
 * document content: no review engine, no `version` bump. All functions run in the caller's
 * transaction through `ctx.client`.
 */
export declare const PURCHASE_ATTACHMENT_MAX_BYTES: number;
export declare const PURCHASE_ATTACHMENT_MAX_PER_DOCUMENT = 5;
export interface UploadFileInput {
    filename: string;
    stream: Readable;
    isTruncated: () => boolean;
}
export interface UploadOutcome {
    attachment: PurchaseAttachmentView;
    storageKey: string;
}
/** The client's name without path segments or control characters, at most 200 characters; falls back to `bill.<ext>`. */
export declare function safeFileName(raw: string, extension: string): string;
export declare function list(ctx: PurchaseCtx, documentId: string): Promise<PurchaseAttachmentView[]>;
export declare function upload(ctx: PurchaseCtx, documentId: string, file: UploadFileInput): Promise<UploadOutcome>;
/** The upload succeeded but the request then failed (the transaction rolls back): remove the file, best effort. */
export declare function abandonUpload(storageKey: string, log?: (message: string) => void): Promise<void>;
/** For the content route: the live attachment (a removed one is not found). */
export declare function getForContent(ctx: PurchaseCtx, documentId: string, id: string): Promise<repo.AttachmentFull>;
/**
 * D4: removable by the uploader or a `purchase.approve` holder, only while the document is a draft;
 * once posted or issued the evidence is permanent. Soft delete; the file stays on disk.
 */
export declare function remove(ctx: PurchaseCtx, documentId: string, id: string): Promise<void>;
