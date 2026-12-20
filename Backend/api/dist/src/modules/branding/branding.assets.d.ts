import { type BrandAssetKind } from '@books/shared';
import type { Readable } from 'node:stream';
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
export declare function storeAsset(brandId: string, kind: BrandAssetKind, stream: Readable): Promise<StoredAsset>;
export declare function removeAsset(key: string, log?: (message: string) => void): Promise<void>;
/** The public path T-2302 serves; `?v=` busts caches when the file changes. */
export declare function publicAssetPath(brandId: string, kind: BrandAssetKind, sha256: string): string;
