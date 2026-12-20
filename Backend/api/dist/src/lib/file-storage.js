import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { FILE_STORAGE_ROOT } from '../config/env.js';
/**
 * Local file storage shared with Backend/parser (HANDOFF §0, §6.4): Node
 * writes an upload under a key, then hands the parser the KEY, never bytes.
 * Keys are relative to `FILE_STORAGE_ROOT`.
 */
/** How many leading bytes `writeStreamToStorage` hands back for content sniffing. */
const HEAD_BYTES = 8 * 1024;
export class StorageKeyError extends Error {
    constructor(key) {
        super(`Invalid storage key: ${JSON.stringify(key)}`);
        this.name = 'StorageKeyError';
    }
}
export class FileTooLargeError extends Error {
    maxBytes;
    constructor(maxBytes) {
        super(`File exceeds the ${maxBytes}-byte limit.`);
        this.maxBytes = maxBytes;
        this.name = 'FileTooLargeError';
    }
}
export function storageRoot() {
    return FILE_STORAGE_ROOT;
}
/** Absolute path for a storage key. Rejects absolute keys, `..` segments, NUL bytes and anything that resolves outside the root. */
export function resolveStorageKey(key) {
    if (!key || key.includes('\0') || isAbsolute(key) || key.split(/[\\/]/).includes('..')) {
        throw new StorageKeyError(key);
    }
    const root = storageRoot();
    const full = resolve(root, key);
    const rel = relative(root, full);
    if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) {
        throw new StorageKeyError(key);
    }
    return full;
}
/**
 * Streams `stream` to `<key>.part` while hashing and counting, then renames it
 * to `key`. On any failure the `.part` file is removed and the error rethrown.
 * `maxBytes` aborts the write with `FileTooLargeError` the moment it is crossed.
 */
export async function writeStreamToStorage(key, stream, options = {}) {
    const finalPath = resolveStorageKey(key);
    const partPath = `${finalPath}.part`;
    await mkdir(dirname(finalPath), { recursive: true });
    const hash = createHash('sha256');
    const headChunks = [];
    let headLength = 0;
    let sizeBytes = 0;
    const meter = new Transform({
        transform(chunk, _encoding, callback) {
            sizeBytes += chunk.length;
            if (options.maxBytes !== undefined && sizeBytes > options.maxBytes) {
                callback(new FileTooLargeError(options.maxBytes));
                return;
            }
            hash.update(chunk);
            if (headLength < HEAD_BYTES) {
                const slice = chunk.subarray(0, HEAD_BYTES - headLength);
                headChunks.push(slice);
                headLength += slice.length;
            }
            callback(null, chunk);
        },
    });
    try {
        await pipeline(stream, meter, createWriteStream(partPath));
        await rename(partPath, finalPath);
    }
    catch (error) {
        await rm(partPath, { force: true }).catch(() => undefined);
        throw error;
    }
    return { sha256: hash.digest('hex'), sizeBytes, head: Buffer.concat(headChunks) };
}
/** Removes a stored file (and any leftover `.part`); a missing file is not an error. */
export async function removeStorageKey(key) {
    const path = resolveStorageKey(key);
    await rm(path, { force: true });
    await rm(`${path}.part`, { force: true });
}
//# sourceMappingURL=file-storage.js.map