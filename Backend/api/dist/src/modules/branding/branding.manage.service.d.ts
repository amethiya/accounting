import { type BrandAssetKind, type BrandAssignRequest, type BrandCreateRequest, type BrandDetail, type BrandListQuery, type BrandListResponse, type BrandUpdateRequest, type BrandValidateResponse } from '@books/shared';
import type { Readable } from 'node:stream';
import type { PoolClient } from 'pg';
/**
 * T-2301: brand management (platform staff and the partner admin of one partner). Layering: controller -> here -> repository.
 * Visibility is decided here (a partner sees only its own brand: a foreign brand is 404, never 403) and backed by the RLS
 * update policy (migration 0039).
 */
export interface BrandsCtx {
    client: PoolClient;
    actor: {
        userId: string;
        ip: string;
        requestId: string;
    };
    scopeType: 'platform' | 'partner';
    /** The acting partner when `scopeType` is `partner`. */
    partnerId: string | null;
}
export declare function list(ctx: BrandsCtx, query: BrandListQuery): Promise<BrandListResponse>;
export declare function get(ctx: BrandsCtx, id: string): Promise<BrandDetail>;
/** Never throws for an invalid brand: the verdict is the answer (D5). */
export declare function validate(brand: unknown): BrandValidateResponse;
export declare function create(ctx: BrandsCtx, body: BrandCreateRequest): Promise<BrandDetail>;
export declare function update(ctx: BrandsCtx, id: string, body: BrandUpdateRequest): Promise<BrandDetail>;
export declare function assign(ctx: BrandsCtx, id: string, body: BrandAssignRequest): Promise<BrandDetail>;
export declare function archive(ctx: BrandsCtx, id: string, version: number): Promise<BrandDetail>;
export declare function restore(ctx: BrandsCtx, id: string, version: number): Promise<BrandDetail>;
export declare function uploadAsset(ctx: BrandsCtx, id: string, kind: BrandAssetKind, stream: Readable, log: (m: string) => void): Promise<{
    detail: BrandDetail;
    storedKey: string;
}>;
/** For a caller whose request failed AFTER a successful upload (the transaction rolls back, the file must go too). */
export declare function discardStoredAsset(key: string, log: (m: string) => void): Promise<void>;
export declare function removeUploadedAsset(ctx: BrandsCtx, id: string, kind: BrandAssetKind, log: (m: string) => void): Promise<BrandDetail>;
