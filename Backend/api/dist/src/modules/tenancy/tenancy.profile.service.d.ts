import { type CompanyProfile, type UpdateCompanyProfileBody } from '@books/shared';
import type { PoolClient } from 'pg';
import type { TenancyContext } from '../../common/context.js';
/**
 * T-0704 — the company profile and its logo. Company-scoped (D2): the path id
 * must equal the active `X-Company-Id`, which `tenancy.plugin.ts` already
 * admitted through ONE assignment; the route's permission was checked against
 * that assignment's set. No company id is ever taken from the body.
 */
export interface Actor {
    userId?: string;
    ip?: string;
    requestId?: string;
}
export declare const LOGO_MAX_BYTES: number;
declare const LOGO_TYPES: {
    readonly 'image/png': "png";
    readonly 'image/jpeg': "jpg";
    readonly 'image/webp': "webp";
};
type LogoType = keyof typeof LOGO_TYPES;
/** Judged by the bytes, never by extension or the client's content type (D7). SVG matches nothing here. */
export declare function sniffLogoType(bytes: Buffer): LogoType | null;
/** `GET /companies/:id/profile`. */
export declare function getProfile(client: PoolClient, tenancy: TenancyContext, companyId: string): Promise<CompanyProfile>;
/** `PUT /companies/:id/profile` — replaces the profile; optional fields left out are cleared. */
export declare function updateProfile(client: PoolClient, tenancy: TenancyContext, companyId: string, body: UpdateCompanyProfileBody, actor: Actor): Promise<CompanyProfile>;
/** `PUT /companies/:id/logo`. The bytes were already size-limited by the controller; type is judged here. */
export declare function setLogo(client: PoolClient, tenancy: TenancyContext, companyId: string, bytes: Buffer, actor: Actor): Promise<CompanyProfile>;
/** `DELETE /companies/:id/logo` — clears the reference, keeps the file. */
export declare function removeLogo(client: PoolClient, tenancy: TenancyContext, companyId: string, actor: Actor): Promise<CompanyProfile>;
export interface LogoFile {
    bytes: Buffer;
    contentType: string;
    sha256: string;
}
/** `GET /companies/:id/logo`. */
export declare function readLogo(client: PoolClient, tenancy: TenancyContext, companyId: string): Promise<LogoFile>;
export {};
