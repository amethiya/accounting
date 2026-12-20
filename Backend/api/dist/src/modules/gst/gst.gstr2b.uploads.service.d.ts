import { type Gst2bRowListQuery, type Gst2bRowListResponse, type Gst2bUploadListQuery, type Gst2bUploadListResponse, type Gst2bUploadView } from '@books/shared';
import type { Readable } from 'node:stream';
import * as repo from './gst.gstr2b.uploads.repository.js';
import type { GstCtx } from './gst.types.js';
/** The client's name without path segments or control characters, at most 255 characters. */
export declare function safeFileName(raw: string, extension: string): string;
export declare function toView(r: repo.UploadRow): Gst2bUploadView;
export interface UploadFileInput {
    filename: string;
    stream: Readable;
    isTruncated: () => boolean;
}
export interface UploadOutcome {
    upload: Gst2bUploadView;
    storageKey: string;
}
/** D1/D2: store, sniff, fingerprint, insert `queued`, queue the job after commit. */
export declare function upload(ctx: GstCtx, file: UploadFileInput): Promise<UploadOutcome>;
/** The upload succeeded but the request then failed (the transaction rolls back): remove the file, best effort. */
export declare function abandonUpload(storageKey: string, log?: (message: string) => void): Promise<void>;
export declare function list(ctx: GstCtx, query: Gst2bUploadListQuery): Promise<Gst2bUploadListResponse>;
export declare function get(ctx: GstCtx, id: string): Promise<Gst2bUploadView>;
export declare function listRows(ctx: GstCtx, id: string, query: Gst2bRowListQuery): Promise<Gst2bRowListResponse>;
/** D6: discard; if it was the active upload the most recent earlier ready one of the month becomes active again. */
export declare function discard(ctx: GstCtx, id: string): Promise<Gst2bUploadView>;
/** Only a failed, undiscarded upload; back to `queued`, a new round, queued after commit. */
export declare function retry(ctx: GstCtx, id: string): Promise<Gst2bUploadView>;
