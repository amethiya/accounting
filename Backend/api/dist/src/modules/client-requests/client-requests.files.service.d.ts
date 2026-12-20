import type { ClientRequestDetailView, ClientRequestFilesFields, ClientRequestFileView, ClientRequestSide } from '@books/shared';
import type { Readable } from 'node:stream';
import * as filesRepo from './client-requests.files.repository.js';
import type { ClientRequestCtx } from './client-requests.types.js';
/**
 * T-1802 - files on a client request. A file belongs to a message: one multipart request creates one message with an
 * optional body and 1-5 files, with the same turn handover as a reply (T-1801 D2). Bytes live under
 * `client-requests/<companyId>/<requestId>/<fileId>` (no user-supplied name in the key). Removing a file is a soft
 * delete by its uploader within 24 hours; the bytes are KEPT (Q-CP-02 A, recorded in docs/big-decisions.md).
 */
export declare const CLIENT_REQUEST_FILE_ROUTE_MAX_FILES = 5;
export interface UploadFileInput {
    filename: string;
    mimetype: string;
    stream: Readable;
    isTruncated: () => boolean;
}
/** A file already written to storage, waiting for the message that will own it. */
export interface StoredUpload {
    id: string;
    storageKey: string;
    fileName: string;
    contentType: string;
    sizeBytes: number;
    sha256: string;
}
/** The client's name without path segments or control characters, at most 200 characters; falls back to `file.<ext>`. */
export declare function safeFileName(raw: string, extension: string): string;
export interface UploadStart {
    fields: ClientRequestFilesFields;
    side: ClientRequestSide;
}
/**
 * Checked before the first byte is written: the caller may reply, the request is open, the text fields are valid,
 * and the 25-file limit still has room. Everything is checked again under the row lock in `commitUpload`.
 */
export declare function beginUpload(ctx: ClientRequestCtx, requestId: string, rawFields: Record<string, string>): Promise<UploadStart>;
/** Streams one file to storage and checks it. On any failure its bytes (and `.part`) are gone. */
export declare function storeFile(ctx: ClientRequestCtx, requestId: string, file: UploadFileInput): Promise<StoredUpload>;
/** The request failed after files were stored (the transaction rolls back): remove them, best effort. */
export declare function abandonUploads(keys: string[], log?: (message: string) => void): Promise<void>;
/** Creates the message (with `has_files` set in the INSERT) and the file rows, hands the turn over, audits each file. */
export declare function commitUpload(ctx: ClientRequestCtx, requestId: string, start: UploadStart, uploads: StoredUpload[]): Promise<ClientRequestDetailView>;
export declare function list(ctx: ClientRequestCtx, requestId: string): Promise<ClientRequestFileView[]>;
export declare function getForContent(ctx: ClientRequestCtx, requestId: string, fileId: string): Promise<filesRepo.FileRow>;
/** D7: the uploader only, while the request is open, within 24 hours of upload. Soft delete; the bytes stay (Q-CP-02 A). */
export declare function remove(ctx: ClientRequestCtx, requestId: string, fileId: string): Promise<void>;
