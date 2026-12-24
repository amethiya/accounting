import { missingProfileFields, type CompanyProfile, type UpdateCompanyProfileBody } from '@books/shared';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import type { PoolClient } from 'pg';

import { withCompanyDbErrors } from './tenancy.errors.js';
import * as profileRepo from './tenancy.profile.repository.js';
import { findCompanyById, type CompanyRow } from './tenancy.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { API_PREFIX } from '../../config/constants.js';
import { resolveStorageKey, writeStreamToStorage } from '../../lib/file-storage.js';
import { recordOn } from '../audit/audit.service.js';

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

export const LOGO_MAX_BYTES = 1024 * 1024;

const LOGO_TYPES = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
} as const;
type LogoType = keyof typeof LOGO_TYPES;

/** Judged by the bytes, never by extension or the client's content type (D7). SVG matches nothing here. */
export function sniffLogoType(bytes: Buffer): LogoType | null {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 12 && bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

function requireActiveCompany(tenancy: TenancyContext, companyId: string): void {
  if (tenancy.companyId !== companyId) throw new AppError('TENANCY_PATH_COMPANY_MISMATCH');
}

function toProfile(row: CompanyRow): CompanyProfile {
  return {
    id: row.id,
    name: row.name,
    legalName: row.legalName,
    gstin: row.gstin,
    pan: row.pan,
    addressLine1: row.addressLine1,
    addressLine2: row.addressLine2,
    city: row.city,
    stateCode: row.stateCode,
    pincode: row.pincode,
    phone: row.phone,
    email: row.email,
    financialYearStartMonth: row.financialYearStartMonth,
    currency: row.currency,
    entityType: row.entityType,
    logo:
      row.logoContentType !== null && row.logoUpdatedAt !== null
        ? { url: `${API_PREFIX}/companies/${row.id}/logo`, contentType: row.logoContentType, updatedAt: row.logoUpdatedAt }
        : null,
    completeness: { missing: missingProfileFields(row) },
    updatedAt: row.updatedAt,
  };
}

async function loadCompany(client: PoolClient, companyId: string): Promise<CompanyRow> {
  const row = await findCompanyById(client, companyId);
  // RLS hides every other company, so "absent" and "not yours" are the same answer.
  if (!row) throw new AppError('TENANCY_COMPANY_FORBIDDEN');
  return row;
}

/** `GET /companies/:id/profile`. */
export async function getProfile(client: PoolClient, tenancy: TenancyContext, companyId: string): Promise<CompanyProfile> {
  requireActiveCompany(tenancy, companyId);
  return toProfile(await loadCompany(client, companyId));
}

/** Fields whose old and new values are safe to keep forever in the audit trail (not PII). */
const AUDITED_VALUE_FIELDS = ['name', 'legalName', 'gstin', 'pan', 'stateCode', 'financialYearStartMonth', 'entityType'] as const;
/** Fields recorded by name only: contact details and the address are personal data. */
const AUDITED_NAME_ONLY_FIELDS = ['addressLine1', 'addressLine2', 'city', 'pincode', 'phone', 'email'] as const;

function changeSummary(before: CompanyRow, after: CompanyRow): Record<string, unknown> {
  const changedFields: string[] = [];
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const field of AUDITED_VALUE_FIELDS) {
    if (before[field] !== after[field]) {
      changedFields.push(field);
      changes[field] = { from: before[field], to: after[field] };
    }
  }
  for (const field of AUDITED_NAME_ONLY_FIELDS) {
    if (before[field] !== after[field]) changedFields.push(field);
  }
  return { changedFields, changes };
}

/**
 * Structural cross-field rules (D6; HANDOFF §9.9 — format properties of the
 * identifiers, not tax rules). GSTIN characters 1-2 are the state code, and
 * characters 3-12 are the holder's PAN.
 */
function assertIdentifiersConsistent(body: UpdateCompanyProfileBody): void {
  const gstin = body.gstin ?? null;
  if (gstin !== null && gstin.slice(0, 2) !== body.stateCode) {
    throw new AppError('COMPANY_PROFILE_GSTIN_STATE_MISMATCH', undefined, {
      fieldIssues: { gstin: [{ code: 'GSTIN_STATE_MISMATCH' }], stateCode: [{ code: 'GSTIN_STATE_MISMATCH' }] },
    });
  }
  const pan = body.pan ?? null;
  if (gstin !== null && pan !== null && gstin.slice(2, 12) !== pan) {
    throw new AppError('COMPANY_PROFILE_GSTIN_PAN_MISMATCH', undefined, {
      fieldIssues: { gstin: [{ code: 'INVALID' }], pan: [{ code: 'INVALID' }] },
    });
  }
}

/**
 * Whether bills are already posted, for the state-change question below. Sales and purchase register themselves here,
 * because tenancy calling them would be a cycle.
 */
export type PostedBillsCheck = (client: PoolClient, companyId: string) => Promise<boolean>;
const postedBillsChecks: PostedBillsCheck[] = [];
export function registerPostedBillsCheck(check: PostedBillsCheck): void {
  if (!postedBillsChecks.includes(check)) postedBillsChecks.push(check);
}

/** The state decides between CGST + SGST and IGST. Posted bills keep the tax they were made with, so a change needs a yes. */
async function assertStateChangeMeant(client: PoolClient, before: CompanyRow, body: UpdateCompanyProfileBody): Promise<void> {
  if (body.confirmStateChange || before.stateCode === null || before.stateCode === body.stateCode) return;
  for (const hasPostedBills of postedBillsChecks) {
    if (await hasPostedBills(client, before.id)) throw new AppError('COMPANY_STATE_CHANGE_UNCONFIRMED');
  }
}

/** `PUT /companies/:id/profile` — replaces the profile; optional fields left out are cleared. */
export async function updateProfile(
  client: PoolClient,
  tenancy: TenancyContext,
  companyId: string,
  body: UpdateCompanyProfileBody,
  actor: Actor,
): Promise<CompanyProfile> {
  requireActiveCompany(tenancy, companyId);
  assertIdentifiersConsistent(body);
  const before = await loadCompany(client, companyId);
  await assertStateChangeMeant(client, before, body);

  const after = await withCompanyDbErrors(() =>
    profileRepo.replaceProfile(client, companyId, {
      name: body.name,
      legalName: body.legalName ?? null,
      gstin: body.gstin ?? null,
      pan: body.pan ?? null,
      addressLine1: body.addressLine1,
      addressLine2: body.addressLine2 ?? null,
      city: body.city ?? null,
      stateCode: body.stateCode,
      pincode: body.pincode,
      phone: body.phone,
      email: body.email,
      financialYearStartMonth: body.financialYearStartMonth,
      entityType: body.entityType ?? null,
    }),
  );
  if (!after) throw new AppError('TENANCY_COMPANY_FORBIDDEN');

  await recordOn(
    client,
    {
      action: AUDIT_ACTIONS.COMPANY_PROFILE_UPDATED,
      scopeType: 'company',
      scopeId: companyId,
      companyId,
      entityType: 'company',
      entityId: companyId,
      summary: changeSummary(before, after),
    },
    actor,
  );
  return toProfile(after);
}

/** `PUT /companies/:id/logo`. The bytes were already size-limited by the controller; type is judged here. */
export async function setLogo(
  client: PoolClient,
  tenancy: TenancyContext,
  companyId: string,
  bytes: Buffer,
  actor: Actor,
): Promise<CompanyProfile> {
  requireActiveCompany(tenancy, companyId);
  if (bytes.length > LOGO_MAX_BYTES) throw new AppError('COMPANY_LOGO_TOO_LARGE', { maxBytes: LOGO_MAX_BYTES });
  const contentType = sniffLogoType(bytes);
  if (contentType === null) throw new AppError('COMPANY_LOGO_TYPE_UNSUPPORTED');

  await loadCompany(client, companyId);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  // Content-addressed: an identical re-upload rewrites the same file. Old files are kept (D7).
  const key = `company-logos/${companyId}/${sha256}.${LOGO_TYPES[contentType]}`;
  const stored = await writeStreamToStorage(key, Readable.from([bytes]), { maxBytes: LOGO_MAX_BYTES });

  const updated = await profileRepo.setLogo(client, companyId, { key, contentType, sha256: stored.sha256 });
  if (!updated) throw new AppError('TENANCY_COMPANY_FORBIDDEN');

  await recordOn(
    client,
    {
      action: AUDIT_ACTIONS.COMPANY_LOGO_UPDATED,
      scopeType: 'company',
      scopeId: companyId,
      companyId,
      entityType: 'company',
      entityId: companyId,
      summary: { operation: 'set', sha256: stored.sha256, sizeBytes: stored.sizeBytes, contentType },
    },
    actor,
  );
  return toProfile(updated);
}

/** `DELETE /companies/:id/logo` — clears the reference, keeps the file. */
export async function removeLogo(client: PoolClient, tenancy: TenancyContext, companyId: string, actor: Actor): Promise<CompanyProfile> {
  requireActiveCompany(tenancy, companyId);
  const logo = await profileRepo.findLogo(client, companyId);
  if (!logo) throw new AppError('COMPANY_LOGO_NOT_FOUND');
  const updated = await profileRepo.clearLogo(client, companyId);
  if (!updated) throw new AppError('TENANCY_COMPANY_FORBIDDEN');
  await recordOn(
    client,
    {
      action: AUDIT_ACTIONS.COMPANY_LOGO_UPDATED,
      scopeType: 'company',
      scopeId: companyId,
      companyId,
      entityType: 'company',
      entityId: companyId,
      summary: { operation: 'removed', sha256: logo.sha256, contentType: logo.contentType },
    },
    actor,
  );
  return toProfile(updated);
}

export interface LogoFile {
  bytes: Buffer;
  contentType: string;
  sha256: string;
}

/** `GET /companies/:id/logo`. */
export async function readLogo(client: PoolClient, tenancy: TenancyContext, companyId: string): Promise<LogoFile> {
  requireActiveCompany(tenancy, companyId);
  const logo = await profileRepo.findLogo(client, companyId);
  if (!logo) throw new AppError('COMPANY_LOGO_NOT_FOUND');
  try {
    const bytes = await readFile(resolveStorageKey(logo.key));
    return { bytes, contentType: logo.contentType, sha256: logo.sha256 };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') throw new AppError('COMPANY_LOGO_NOT_FOUND');
    throw err;
  }
}
