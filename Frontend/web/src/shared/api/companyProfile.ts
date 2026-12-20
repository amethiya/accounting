import { companyProfile } from '@books/shared';
import type { CompanyProfile, UpdateCompanyProfileBody } from '@books/shared';
import type { z } from 'zod';

import { apiFetch } from './client.js';
import type { BlobDownload } from './client.js';

/**
 * The company profile and logo (T-0704). Parsed with `@books/shared/company` in dev and test
 * builds only, the `masters.ts` convention.
 *
 * Every call names the company in the path AND in `X-Company-Id` (they must match, or the server
 * answers 403 `TENANCY_PATH_COMPANY_MISMATCH`), so a request never leaks into whichever company
 * the store holds when it is sent.
 */

const CONTRACT_CHECK_ENABLED = import.meta.env.DEV;

function checked<S extends z.ZodTypeAny>(schema: S, raw: unknown, what: string): z.infer<S> {
  if (CONTRACT_CHECK_ENABLED) {
    const result = schema.safeParse(raw);
    if (!result.success) {
      throw new Error(`shared/api/companyProfile.ts: ${what} did not match the shared schema: ${result.error.message}`);
    }
  }
  return raw as z.infer<S>;
}

/** Read from `/companies/:id/profile`, not `/companies/:id`: only the profile carries `completeness` and `logo`. */
export async function getCompanyProfile(companyId: string, signal?: AbortSignal): Promise<CompanyProfile> {
  const raw = await apiFetch<unknown>(`/companies/${companyId}/profile`, { companyId, signal });
  return checked(companyProfile, raw, 'GET profile');
}

/** `PUT` replaces the profile: the body is always the whole form, and a field left out would be cleared. */
export async function putCompanyProfile(companyId: string, body: UpdateCompanyProfileBody): Promise<CompanyProfile> {
  const raw = await apiFetch<unknown>(`/companies/${companyId}/profile`, { method: 'PUT', body, companyId });
  return checked(companyProfile, raw, 'PUT profile');
}

/** Multipart with exactly one `file` part. */
export async function uploadCompanyLogo(companyId: string, file: File): Promise<CompanyProfile> {
  const form = new FormData();
  form.append('file', file);
  const raw = await apiFetch<unknown>(`/companies/${companyId}/logo`, { method: 'PUT', body: form, companyId });
  return checked(companyProfile, raw, 'PUT logo');
}

export async function deleteCompanyLogo(companyId: string): Promise<CompanyProfile> {
  const raw = await apiFetch<unknown>(`/companies/${companyId}/logo`, { method: 'DELETE', companyId });
  return checked(companyProfile, raw, 'DELETE logo');
}

/** The logo bytes. `GET …/logo` needs the `Authorization` header, so it is fetched as a blob and shown through an object URL. */
export async function fetchCompanyLogo(companyId: string, signal?: AbortSignal): Promise<BlobDownload> {
  return apiFetch<BlobDownload>(`/companies/${companyId}/logo`, { companyId, responseType: 'blob', signal });
}

export const companyKeys = {
  all: ['company'] as const,
  profile: (companyId: string) => ['company', companyId, 'profile'] as const,
  logo: (companyId: string, updatedAt: string) => ['company', companyId, 'logo', updatedAt] as const,
};
