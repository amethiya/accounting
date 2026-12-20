import type { Readable } from 'node:stream';
export declare class StorageKeyError extends Error {
    constructor(key: string);
}
export declare class FileTooLargeError extends Error {
    readonly maxBytes: number;
    constructor(maxBytes: number);
}
export declare function storageRoot(): string;
/** Absolute path for a storage key. Rejects absolute keys, `..` segments, NUL bytes and anything that resolves outside the root. */
export declare function resolveStorageKey(key: string): string;
export interface StoredFile {
    sha256: string;
    sizeBytes: number;
    /** The first bytes of the file (up to 8 KB), for signature checks. */
    head: Buffer;
}
/**
 * Streams `stream` to `<key>.part` while hashing and counting, then renames it
 * to `key`. On any failure the `.part` file is removed and the error rethrown.
 * `maxBytes` aborts the write with `FileTooLargeError` the moment it is crossed.
 */
export declare function writeStreamToStorage(key: string, stream: Readable, options?: {
    maxBytes?: number;
}): Promise<StoredFile>;
/** Removes a stored file (and any leftover `.part`); a missing file is not an error. */
export declare function removeStorageKey(key: string): Promise<void>;
