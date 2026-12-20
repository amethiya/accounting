import {
  type BrandAssetKind,
  type BrandAssignRequest,
  type BrandCreateRequest,
  type BrandDetail,
  type BrandListItem,
  type BrandListQuery,
  type BrandListResponse,
  type BrandUpdateRequest,
  type BrandValidateResponse,
} from '@books/shared';
import type { Brand } from '@books/theme/core';
import type { Readable } from 'node:stream';
import type { PoolClient } from 'pg';

import { publicAssetPath, removeAsset, storeAsset } from './branding.assets.js';
import * as repo from './branding.repository.js';
import { assertValidBrand, validateBrandDraft } from './branding.validate.js';
import { afterCommit } from '../../common/after-commit.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';

/**
 * T-2301: brand management (platform staff and the partner admin of one partner). Layering: controller -> here -> repository.
 * Visibility is decided here (a partner sees only its own brand: a foreign brand is 404, never 403) and backed by the RLS
 * update policy (migration 0039).
 */
export interface BrandsCtx {
  client: PoolClient;
  actor: { userId: string; ip: string; requestId: string };
  scopeType: 'platform' | 'partner';
  /** The acting partner when `scopeType` is `partner`. */
  partnerId: string | null;
}

function requirePlatform(ctx: BrandsCtx): void {
  if (ctx.scopeType !== 'platform') throw new AppError('TENANCY_SCOPE_FORBIDDEN');
}

function auditScope(ctx: BrandsCtx): { scopeType: 'platform' | 'partner'; scopeId?: string } {
  return ctx.scopeType === 'partner' && ctx.partnerId ? { scopeType: 'partner', scopeId: ctx.partnerId } : { scopeType: 'platform' };
}

async function audit(ctx: BrandsCtx, action: string, brandId: string, summary: Record<string, unknown>): Promise<void> {
  await recordOn(ctx.client, { action, ...auditScope(ctx), entityType: 'brand', entityId: brandId, summary }, ctx.actor);
}

const tokens = (row: repo.BrandRow): Brand => row.brand as Brand;

function toListItem(row: repo.BrandRow): BrandListItem {
  const b = tokens(row);
  return {
    id: row.id,
    name: row.name,
    isPlatformDefault: row.isPlatformDefault,
    status: row.status,
    partner: row.partnerId ? { id: row.partnerId, name: row.partnerName ?? '', slug: row.partnerSlug ?? '' } : null,
    logoUrl: b.logo,
    primaryLight: b.colors.primary,
    primaryDark: b.darkColors.primary,
    version: row.version,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toDetail(row: repo.BrandRow): BrandDetail {
  return {
    ...toListItem(row),
    brand: tokens(row) as BrandDetail['brand'],
    supportEmail: row.supportEmail,
    supportPhone: row.supportPhone,
    supportUrl: row.supportUrl,
    emailSenderName: row.emailSenderName,
    emailFooter: row.emailFooter,
    pdfFooter: row.pdfFooter,
    showPoweredBy: row.showPoweredBy,
    hasLogoUpload: row.logoFileKey !== null,
    hasFaviconUpload: row.faviconFileKey !== null,
    faviconUrl: row.faviconSha256 ? publicAssetPath(row.id, 'favicon', row.faviconSha256) : null,
    createdAt: row.createdAt.toISOString(),
    updatedBy: row.updatedByName,
  };
}

/** The brand if the caller may see it, else 404 (also for another partner's brand). */
async function loadVisible(ctx: BrandsCtx, id: string): Promise<repo.BrandRow> {
  const row = await repo.findById(ctx.client, id);
  if (!row || (ctx.scopeType === 'partner' && (ctx.partnerId === null || row.partnerId !== ctx.partnerId))) throw new AppError('BRAND_NOT_FOUND');
  return row;
}

async function reload(ctx: BrandsCtx, id: string): Promise<BrandDetail> {
  const row = await repo.findById(ctx.client, id);
  if (!row) throw new AppError('BRAND_NOT_FOUND');
  return toDetail(row);
}

function requireActive(row: repo.BrandRow): void {
  if (row.status === 'archived') throw new AppError('BRAND_ARCHIVED');
}

function requireVersion(row: repo.BrandRow, version: number): void {
  if (row.version !== version) throw new AppError('BRAND_VERSION_CONFLICT');
}

/** After a guarded UPDATE matched nothing: the row was visible a moment ago, so a concurrent writer won. */
function requireWritten(ok: boolean): void {
  if (!ok) throw new AppError('BRAND_VERSION_CONFLICT');
}

// ------------------------------------------------------------------- reads

export async function list(ctx: BrandsCtx, query: BrandListQuery): Promise<BrandListResponse> {
  if (ctx.scopeType === 'partner' && ctx.partnerId === null) return { items: [] };
  const rows = await repo.list(ctx.client, { status: query.status, q: query.q, partnerId: ctx.scopeType === 'partner' ? ctx.partnerId : null });
  return { items: rows.map(toListItem) };
}

export async function get(ctx: BrandsCtx, id: string): Promise<BrandDetail> {
  return toDetail(await loadVisible(ctx, id));
}

/** Never throws for an invalid brand: the verdict is the answer (D5). */
export function validate(brand: unknown): BrandValidateResponse {
  return validateBrandDraft(brand);
}

// ------------------------------------------------------------------ writes

export async function create(ctx: BrandsCtx, body: BrandCreateRequest): Promise<BrandDetail> {
  requirePlatform(ctx);
  const source = body.copyFromBrandId ? await repo.findById(ctx.client, body.copyFromBrandId) : await repo.findPlatformDefault(ctx.client);
  if (!source) throw new AppError('BRAND_NOT_FOUND');
  if (body.partnerId) {
    if (!(await repo.partnerExists(ctx.client, body.partnerId))) throw new AppError('TENANCY_PARTNER_NOT_FOUND');
    if (await repo.partnerTakenBy(ctx.client, body.partnerId)) throw new AppError('BRAND_PARTNER_TAKEN');
  }
  // D8: a copy of the source tokens with the new product name. An uploaded source logo is not shared: use its original path.
  const copy = structuredClone(tokens(source));
  copy.name = body.name;
  if (source.logoFileKey && source.logoSourcePath) copy.logo = source.logoSourcePath;
  const id = await repo.insert(ctx.client, {
    partnerId: body.partnerId ?? null,
    name: body.name,
    brand: copy,
    emailSenderName: body.name.slice(0, 100),
    userId: ctx.actor.userId,
  });
  await audit(ctx, AUDIT_ACTIONS.BRAND_CREATED, id, { name: body.name, copiedFrom: source.id, partnerId: body.partnerId ?? null });
  return reload(ctx, id);
}

const PROFILE_FIELDS = ['supportEmail', 'supportPhone', 'supportUrl', 'emailSenderName', 'emailFooter', 'pdfFooter', 'showPoweredBy'] as const;

function changedTokenNames(a: Record<string, string>, b: Record<string, string>): string[] {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).sort();
}

export async function update(ctx: BrandsCtx, id: string, body: BrandUpdateRequest): Promise<BrandDetail> {
  const row = await loadVisible(ctx, id);
  requireActive(row);
  // Powered-by is a commercial lever (Q-WL-05): only platform staff change it. An unchanged value is accepted.
  if (ctx.scopeType === 'partner' && body.showPoweredBy !== row.showPoweredBy) throw new AppError('BRAND_FIELD_FORBIDDEN', { field: 'showPoweredBy' });
  requireVersion(row, body.version);

  // An uploaded logo is owned by the server: the stored public path wins over whatever the editor sent.
  const incoming = { ...(body.brand as unknown as Brand) };
  if (row.logoFileKey && row.logoSha256) incoming.logo = publicAssetPath(row.id, 'logo', row.logoSha256);
  const brand = assertValidBrand(incoming);

  const before = tokens(row);
  const changedProfile = PROFILE_FIELDS.filter((f) => body[f] !== row[f]);
  const otherChanged = (['name', 'logo', 'radius', 'fontFamily', 'defaultLocale'] as const).filter((k) => before[k] !== brand[k]);

  requireWritten(
    await repo.updateProfile(
      ctx.client,
      id,
      body.version,
      {
        name: brand.name,
        brand,
        supportEmail: body.supportEmail,
        supportPhone: body.supportPhone,
        supportUrl: body.supportUrl,
        emailSenderName: body.emailSenderName,
        emailFooter: body.emailFooter,
        pdfFooter: body.pdfFooter,
        showPoweredBy: body.showPoweredBy,
      },
      ctx.actor.userId,
    ),
  );
  await audit(ctx, AUDIT_ACTIONS.BRAND_UPDATED, id, {
    profileFields: changedProfile,
    lightTokens: changedTokenNames(before.colors, brand.colors),
    darkTokens: changedTokenNames(before.darkColors, brand.darkColors),
    otherFields: [...new Set(otherChanged)],
    stringsChanged: JSON.stringify(before.strings ?? null) !== JSON.stringify(brand.strings ?? null),
    version: body.version + 1,
  });
  return reload(ctx, id);
}

export async function assign(ctx: BrandsCtx, id: string, body: BrandAssignRequest): Promise<BrandDetail> {
  requirePlatform(ctx);
  const row = await loadVisible(ctx, id);
  if (row.isPlatformDefault) throw new AppError('BRAND_DEFAULT_IMMUTABLE');
  requireActive(row);
  requireVersion(row, body.version);
  if (body.partnerId) {
    if (!(await repo.partnerExists(ctx.client, body.partnerId))) throw new AppError('TENANCY_PARTNER_NOT_FOUND');
    const taken = await repo.partnerTakenBy(ctx.client, body.partnerId);
    if (taken && taken !== id) throw new AppError('BRAND_PARTNER_TAKEN');
  }
  requireWritten(await repo.updatePartner(ctx.client, id, body.version, body.partnerId, ctx.actor.userId));
  await audit(ctx, AUDIT_ACTIONS.BRAND_ASSIGNED, id, { fromPartnerId: row.partnerId, toPartnerId: body.partnerId });
  return reload(ctx, id);
}

export async function archive(ctx: BrandsCtx, id: string, version: number): Promise<BrandDetail> {
  requirePlatform(ctx);
  const row = await loadVisible(ctx, id);
  if (row.isPlatformDefault) throw new AppError('BRAND_DEFAULT_IMMUTABLE');
  requireActive(row);
  if (row.partnerId) throw new AppError('BRAND_ASSIGNED');
  requireVersion(row, version);
  requireWritten(await repo.updateStatus(ctx.client, id, version, 'archived', ctx.actor.userId));
  await audit(ctx, AUDIT_ACTIONS.BRAND_ARCHIVED, id, { name: row.name });
  return reload(ctx, id);
}

export async function restore(ctx: BrandsCtx, id: string, version: number): Promise<BrandDetail> {
  requirePlatform(ctx);
  const row = await loadVisible(ctx, id);
  if (row.status !== 'archived') throw new AppError('BRAND_NOT_ARCHIVED');
  requireVersion(row, version);
  requireWritten(await repo.updateStatus(ctx.client, id, version, 'active', ctx.actor.userId));
  await audit(ctx, AUDIT_ACTIONS.BRAND_RESTORED, id, { name: row.name });
  return reload(ctx, id);
}

// ------------------------------------------------------------------ assets

export async function uploadAsset(ctx: BrandsCtx, id: string, kind: BrandAssetKind, stream: Readable, log: (m: string) => void): Promise<{ detail: BrandDetail; storedKey: string }> {
  const row = await loadVisible(ctx, id);
  requireActive(row);
  const stored = await storeAsset(id, kind, stream);
  try {
    const oldKey = kind === 'logo' ? row.logoFileKey : row.faviconFileKey;
    let update: repo.AssetUpdate = { kind, fileKey: stored.key, contentType: stored.contentType, sha256: stored.sha256 };
    if (kind === 'logo') {
      const brand = structuredClone(tokens(row));
      // Remember the pre-upload path once, so DELETE can restore it (D9).
      const source = row.logoFileKey ? row.logoSourcePath : brand.logo;
      brand.logo = publicAssetPath(id, 'logo', stored.sha256);
      update = { ...update, brand, logoSourcePath: source };
    }
    if (!(await repo.updateAsset(ctx.client, id, update, ctx.actor.userId))) throw new AppError('BRAND_NOT_FOUND');
    await audit(ctx, AUDIT_ACTIONS.BRAND_ASSET_UPLOADED, id, { kind, contentType: stored.contentType, sizeBytes: stored.sizeBytes, sha256: stored.sha256 });
    // The old file goes only once the new row is committed; if the transaction rolls back the new file goes instead (catch).
    if (oldKey) afterCommit(ctx.client, () => removeAsset(oldKey, log));
    return { detail: await reload(ctx, id), storedKey: stored.key };
  } catch (error) {
    await removeAsset(stored.key, log);
    throw error;
  }
}

/** For a caller whose request failed AFTER a successful upload (the transaction rolls back, the file must go too). */
export async function discardStoredAsset(key: string, log: (m: string) => void): Promise<void> {
  await removeAsset(key, log);
}

export async function removeUploadedAsset(ctx: BrandsCtx, id: string, kind: BrandAssetKind, log: (m: string) => void): Promise<BrandDetail> {
  const row = await loadVisible(ctx, id);
  requireActive(row);
  const key = kind === 'logo' ? row.logoFileKey : row.faviconFileKey;
  if (!key) throw new AppError('BRAND_ASSET_NOT_FOUND');
  let update: repo.AssetUpdate = { kind, fileKey: null, contentType: null, sha256: null };
  if (kind === 'logo') {
    const brand = structuredClone(tokens(row));
    if (row.logoSourcePath) brand.logo = row.logoSourcePath;
    update = { ...update, brand, logoSourcePath: null };
  }
  if (!(await repo.updateAsset(ctx.client, id, update, ctx.actor.userId))) throw new AppError('BRAND_NOT_FOUND');
  const sha = kind === 'logo' ? row.logoSha256 : row.faviconSha256;
  const contentType = kind === 'logo' ? row.logoContentType : row.faviconContentType;
  await audit(ctx, AUDIT_ACTIONS.BRAND_ASSET_REMOVED, id, { kind, contentType, sha256: sha });
  afterCommit(ctx.client, () => removeAsset(key, log));
  return reload(ctx, id);
}
