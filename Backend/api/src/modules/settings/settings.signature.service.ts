import type { SignatureView } from '@books/shared';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import type { PoolClient } from 'pg';

import type { SettingsCtx } from './settings.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { env } from '../../config/env.js';
import { resolveStorageKey, writeStreamToStorage } from '../../lib/file-storage.js';
import { readCertificate, signPdf } from '../../lib/pdf-sign.js';
import { recordOn } from '../audit/audit.service.js';
import { sniffLogoType } from '../tenancy/tenancy.profile.service.js';

/**
 * T-6510: the signature a company puts on what it prints: a picture, a digital certificate, or both. Only documents that
 * are issued carry either; a draft or a cancelled one never looks signed.
 */
export const SIGNATURE_IMAGE_MAX_BYTES = 512 * 1024;
export const CERTIFICATE_MAX_BYTES = 100 * 1024;

const EXTENSION = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' } as const;

interface Row {
  imageKey: string | null;
  imageType: string | null;
  imageAt: Date | null;
  certificate: string | null;
  certificatePassword: string | null;
  certificateName: string | null;
  certificateIssuer: string | null;
  validFrom: Date | null;
  validTo: Date | null;
}

async function find(client: PoolClient, companyId: string): Promise<Row | null> {
  const { rows } = await client.query<Row>(
    `SELECT image_key AS "imageKey", image_type AS "imageType", image_at AS "imageAt", certificate, certificate_password AS "certificatePassword",
            certificate_name AS "certificateName", certificate_issuer AS "certificateIssuer", valid_from AS "validFrom", valid_to AS "validTo"
       FROM company_signatures WHERE company_id = $1`,
    [companyId],
  );
  return rows[0] ?? null;
}

/** Writes the named columns of the company's one row. Column names come from this file only. */
async function save(ctx: SettingsCtx, values: Record<string, unknown>): Promise<void> {
  const cols = Object.keys(values);
  await ctx.client.query(
    `INSERT INTO company_signatures (company_id, updated_by, ${cols.join(', ')}) VALUES ($1, $2, ${cols.map((_, i) => `$${i + 3}`).join(', ')})
     ON CONFLICT (company_id) DO UPDATE SET updated_by = EXCLUDED.updated_by, updated_at = now(), ${cols.map((c) => `${c} = EXCLUDED.${c}`).join(', ')}`,
    [ctx.companyId, ctx.actor.userId, ...Object.values(values)],
  );
}

async function audit(ctx: SettingsCtx, part: 'image' | 'certificate', operation: 'set' | 'removed'): Promise<void> {
  await recordOn(
    ctx.client,
    { action: AUDIT_ACTIONS.SETTINGS_SIGNATURE_CHANGED, scopeType: 'company', scopeId: ctx.companyId, companyId: ctx.companyId, entityType: 'company_settings', entityId: ctx.companyId, summary: { part, operation } },
    ctx.actor,
  );
}

const inForce = (row: Row, at = Date.now()): boolean => row.validFrom !== null && row.validTo !== null && row.validFrom.getTime() <= at && at <= row.validTo.getTime();

export async function getSignature(ctx: SettingsCtx): Promise<SignatureView> {
  const row = await find(ctx.client, ctx.companyId);
  return {
    image: row?.imageAt ? { updatedAt: row.imageAt.toISOString() } : null,
    certificate: row?.certificateName
      ? { name: row.certificateName, issuer: row.certificateIssuer, validFrom: row.validFrom!.toISOString(), validTo: row.validTo!.toISOString(), inForce: inForce(row) }
      : null,
  };
}

export async function setImage(ctx: SettingsCtx, bytes: Buffer): Promise<SignatureView> {
  const contentType = sniffLogoType(bytes);
  if (contentType === null) throw new AppError('SETTINGS_SIGNATURE_IMAGE_TYPE');
  const key = `company-signatures/${ctx.companyId}/${createHash('sha256').update(bytes).digest('hex')}.${EXTENSION[contentType]}`;
  await writeStreamToStorage(key, Readable.from([bytes]), { maxBytes: SIGNATURE_IMAGE_MAX_BYTES });
  await save(ctx, { image_key: key, image_type: contentType, image_at: new Date() });
  await audit(ctx, 'image', 'set');
  return getSignature(ctx);
}

export async function removeImage(ctx: SettingsCtx): Promise<SignatureView> {
  await save(ctx, { image_key: null, image_type: null, image_at: null });
  await audit(ctx, 'image', 'removed');
  return getSignature(ctx);
}

export async function readImage(client: PoolClient, companyId: string): Promise<{ bytes: Buffer; contentType: string } | null> {
  const row = await find(client, companyId);
  if (!row?.imageKey) return null;
  try {
    return { bytes: await readFile(resolveStorageKey(row.imageKey)), contentType: row.imageType! };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

export async function setCertificate(ctx: SettingsCtx, file: Buffer, password: string): Promise<SignatureView> {
  const read = readCertificate(file, password);
  if (read === 'unreadable') throw new AppError('SETTINGS_CERTIFICATE_UNREADABLE');
  if (read === 'no_key') throw new AppError('SETTINGS_CERTIFICATE_NO_KEY');
  if (read.validTo.getTime() < Date.now()) throw new AppError('SETTINGS_CERTIFICATE_EXPIRED');
  await save(ctx, {
    certificate: seal(file), certificate_password: seal(Buffer.from(password, 'utf8')),
    certificate_name: read.name, certificate_issuer: read.issuer, valid_from: read.validFrom, valid_to: read.validTo,
  });
  await audit(ctx, 'certificate', 'set');
  return getSignature(ctx);
}

export async function removeCertificate(ctx: SettingsCtx): Promise<SignatureView> {
  await save(ctx, { certificate: null, certificate_password: null, certificate_name: null, certificate_issuer: null, valid_from: null, valid_to: null });
  await audit(ctx, 'certificate', 'removed');
  return getSignature(ctx);
}

/** What printing needs, read in the caller's transaction. `sign` works without the database. */
export interface PrintSignature {
  /** A `data:` URI, or null. */
  image: string | null;
  signedBy: string | null;
  /** Signs the finished PDF; null when there is no certificate that counts today. */
  sign: ((pdf: Buffer) => Promise<Buffer>) | null;
}

export async function signatureForPrint(client: PoolClient, companyId: string): Promise<PrintSignature> {
  const row = await find(client, companyId);
  if (!row) return { image: null, signedBy: null, sign: null };
  const image = await readImage(client, companyId);
  const file = row.certificate && inForce(row) ? open(row.certificate) : null;
  const password = file ? open(row.certificatePassword!) : null;
  const certificate = file && password ? { file, password: password.toString('utf8'), name: row.certificateName! } : null;
  return {
    image: image ? `data:${image.contentType};base64,${image.bytes.toString('base64')}` : null,
    signedBy: certificate?.name ?? null,
    sign: certificate ? (pdf) => signPdf(pdf, certificate) : null,
  };
}

/** Bound to this server's JWT_SECRET, like the AI key: change that and the certificate must be uploaded again. */
const KEY = createHash('sha256').update(`signing-certificate:${env.JWT_SECRET}`).digest();

function seal(plain: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', KEY, iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
}

function open(sealed: string): Buffer | null {
  try {
    const bytes = Buffer.from(sealed, 'base64');
    const decipher = createDecipheriv('aes-256-gcm', KEY, bytes.subarray(0, 12));
    decipher.setAuthTag(bytes.subarray(12, 28));
    return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
  } catch {
    return null;
  }
}
