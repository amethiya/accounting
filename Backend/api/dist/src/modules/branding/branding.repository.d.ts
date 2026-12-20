import type { PoolClient } from 'pg';
/**
 * T-1307 / T-2301: data access for `brands` (migrations 0024, 0039). Brand tokens are not tenant data (RLS: read for all),
 * so visibility for a partner admin is decided in the service; the update policy additionally limits partner scope
 * to its own row at the database level.
 */
export interface BrandRow {
    id: string;
    partnerId: string | null;
    isPlatformDefault: boolean;
    name: string;
    brand: unknown;
    version: number;
    status: 'active' | 'archived';
    supportEmail: string | null;
    supportPhone: string | null;
    supportUrl: string | null;
    emailSenderName: string | null;
    emailFooter: string | null;
    pdfFooter: string | null;
    showPoweredBy: boolean;
    logoSourcePath: string | null;
    logoFileKey: string | null;
    logoContentType: string | null;
    logoSha256: string | null;
    faviconFileKey: string | null;
    faviconContentType: string | null;
    faviconSha256: string | null;
    createdAt: Date;
    updatedAt: Date;
    partnerName: string | null;
    partnerSlug: string | null;
    updatedByName: string | null;
}
export declare function findByPartnerId(client: PoolClient, partnerId: string): Promise<BrandRow | null>;
export declare function findPlatformDefault(client: PoolClient): Promise<BrandRow | null>;
export declare function findById(client: PoolClient, id: string): Promise<BrandRow | null>;
export declare function list(client: PoolClient, filter: {
    status: 'active' | 'archived' | 'all';
    q: string | undefined;
    partnerId: string | null;
}): Promise<BrandRow[]>;
export declare function partnerExists(client: PoolClient, partnerId: string): Promise<boolean>;
export declare function partnerTakenBy(client: PoolClient, partnerId: string): Promise<string | null>;
export interface InsertBrand {
    partnerId: string | null;
    name: string;
    brand: unknown;
    emailSenderName: string;
    userId: string;
}
export declare function insert(client: PoolClient, input: InsertBrand): Promise<string>;
export interface UpdateProfile {
    name: string;
    brand: unknown;
    supportEmail: string | null;
    supportPhone: string | null;
    supportUrl: string | null;
    emailSenderName: string;
    emailFooter: string | null;
    pdfFooter: string | null;
    showPoweredBy: boolean;
}
/** Optimistic update: returns false when no row matched id + version (stale, or hidden by RLS). */
export declare function updateProfile(client: PoolClient, id: string, version: number, p: UpdateProfile, userId: string): Promise<boolean>;
export declare function updatePartner(client: PoolClient, id: string, version: number, partnerId: string | null, userId: string): Promise<boolean>;
export declare function updateStatus(client: PoolClient, id: string, version: number, status: 'active' | 'archived', userId: string): Promise<boolean>;
export interface AssetUpdate {
    kind: 'logo' | 'favicon';
    fileKey: string | null;
    contentType: string | null;
    sha256: string | null;
    /** Logo only: the brand JSON with `logo` rewritten, and the remembered pre-upload path. */
    brand?: unknown;
    logoSourcePath?: string | null;
}
/** Asset writes bump the version but are not guarded by it (the file is the intent); returns false if RLS hid the row. */
export declare function updateAsset(client: PoolClient, id: string, a: AssetUpdate, userId: string): Promise<boolean>;
