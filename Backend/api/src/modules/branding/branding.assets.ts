import { BRAND_ASSET_LIMITS, type BrandAssetKind } from '@books/shared';
import { randomUUID } from 'node:crypto';
import { rename } from 'node:fs/promises';
import type { Readable } from 'node:stream';

import { AppError } from '../../common/errors.js';
import { sniffPdfOrImage } from '../../lib/file-signature.js';
import { FileTooLargeError, removeStorageKey, resolveStorageKey, writeStreamToStorage } from '../../lib/file-storage.js';

/**
 * T-2301 D9: brand logo and favicon storage. Raster formats only (no SVG: it can carry script). The type comes from
 * the leading bytes, never from the file name or the client's content type. Stored under `brands/<brandId>/`.
 */
export interface StoredAsset {
  key: string;
  contentType: string;
  sha256: string;
  sizeBytes: number;
}

const EXTENSIONS: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/x-icon': 'ico' };
const ICO = Buffer.from([0x00, 0x00, 0x01, 0x00]);

function sniff(head: Buffer): string | null {
  if (head.length >= 4 && head.subarray(0, 4).equals(ICO)) return 'image/x-icon';
  const image = sniffPdfOrImage(head);
  return image && image.contentType !== 'application/pdf' ? image.contentType : null;
}

export async function storeAsset(brandId: string, kind: BrandAssetKind, stream: Readable): Promise<StoredAsset> {
  const limit = BRAND_ASSET_LIMITS[kind];
  const tentativeKey = `brands/${brandId}/${kind}-${randomUUID()}.upload`;
  let stored;
  try {
    stored = await writeStreamToStorage(tentativeKey, stream, { maxBytes: limit.maxBytes });
  } catch (error) {
    if (error instanceof FileTooLargeError) throw new AppError('BRAND_ASSET_TOO_LARGE', { maxBytes: limit.maxBytes });
    throw error;
  }
  const contentType = sniff(stored.head);
  if (contentType === null || !(limit.contentTypes as readonly string[]).includes(contentType) || stored.sizeBytes === 0) {
    await removeStorageKey(tentativeKey).catch(() => undefined);
    throw new AppError('BRAND_ASSET_TYPE');
  }
  // The final name carries the sniffed extension; the bytes were already hashed while streaming.
  const finalKey = tentativeKey.replace(/\.upload$/, `.${EXTENSIONS[contentType]}`);
  await rename(resolveStorageKey(tentativeKey), resolveStorageKey(finalKey));
  return { key: finalKey, contentType, sha256: stored.sha256, sizeBytes: stored.sizeBytes };
}

export async function removeAsset(key: string, log?: (message: string) => void): Promise<void> {
  await removeStorageKey(key).catch((error: unknown) => log?.(`Could not remove brand asset ${key}: ${String(error)}`));
}

/** The public path T-2302 serves; `?v=` busts caches when the file changes. */
export function publicAssetPath(brandId: string, kind: BrandAssetKind, sha256: string): string {
  return `/api/v1/public/brands/${brandId}/${kind}?v=${sha256.slice(0, 12)}`;
}
