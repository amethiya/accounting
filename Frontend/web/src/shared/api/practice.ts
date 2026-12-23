import {
  accessEntry,
  accessList,
  companyWithVia,
  discoveredCompanyList,
  engagement,
  engagementList,
  firmMemberList,
  myPermissionsResponse,
  myScopeList,
  practiceClientBankAccounts,
  practiceClientSummaryResponse,
  practiceStatementUploadsResponse,
  practiceYearEndResponse,
} from '@books/shared';
import type {
  AccessEntry,
  AccessListQuery,
  CompanyWithVia,
  CreateClientBody,
  DiscoverCompaniesQuery,
  Engagement,
  EngagementList,
  EngagementListQuery,
  ListQuery,
  MyPermissionsResponse,
  PracticeClientBankAccounts,
  PracticeClientSummaryQuery,
  PracticeClientSummaryResponse,
  PracticeStatementUploadsQuery,
  PracticeStatementUploadsResponse,
  PracticeYearEndQuery,
  PracticeYearEndResponse,
} from '@books/shared';
import type { z } from 'zod';

import { apiFetch } from './client.js';
import type { ActingContext } from '../model/session.store.js';

/**
 * The practice-access API (T-0601 / T-0607), as consumed by T-0603. Parsed with
 * `@books/shared/practice` in dev and test builds only, the same convention as `masters.ts`.
 *
 * Routes that must work before (or whatever) a context is chosen send NO context header
 * (`acting: null`): discovery, switch, `/me/scopes`. Firm routes name their firm explicitly,
 * so a request can never leak into whichever context the store holds by the time it is sent.
 */

const CONTRACT_CHECK_ENABLED = import.meta.env.DEV;

function checked<S extends z.ZodTypeAny>(schema: S, raw: unknown, what: string): z.infer<S> {
  if (CONTRACT_CHECK_ENABLED) {
    const result = schema.safeParse(raw);
    if (!result.success) {
      throw new Error(`shared/api/practice.ts: ${what} did not match the expected shape: ${result.error.message}`);
    }
  }
  return raw as z.infer<S>;
}

function withQuery(path: string, query: object): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

const firmActing = (firmId: string): ActingContext => ({ kind: 'scope', scopeType: 'ca_firm', scopeId: firmId });

// ---------------------------------------------------------------- discovery

/** `GET /companies`: every company the caller can open, labelled with how (`via`). Server search and paging. */
export async function discoverCompanies(query: Partial<DiscoverCompaniesQuery>, signal?: AbortSignal) {
  const raw = await apiFetch<unknown>(withQuery('/companies', query), { acting: null, signal });
  return checked(discoveredCompanyList, raw, 'GET /companies');
}

/** `POST /companies/:id/switch`: writes the audit row and returns the company with its `via`. */
export async function switchCompany(companyId: string): Promise<CompanyWithVia> {
  const raw = await apiFetch<unknown>(`/companies/${companyId}/switch`, { method: 'POST', acting: null });
  return checked(companyWithVia, raw, 'POST /companies/:id/switch');
}

/** `GET /me/permissions`: the exact set the server applies for the current context. */
export async function getMyPermissions(acting?: ActingContext | null): Promise<MyPermissionsResponse> {
  const raw = await apiFetch<unknown>('/me/permissions', acting === undefined ? {} : { acting });
  return checked(myPermissionsResponse, raw, 'GET /me/permissions');
}

/** `GET /me/scopes`: the caller's own assignments (CA firm, partner, platform, companies), with names. */
export async function listMyScopes(query: Partial<ListQuery> = { pageSize: 50 }, signal?: AbortSignal) {
  const raw = await apiFetch<unknown>(withQuery('/me/scopes', query), { acting: null, signal });
  return checked(myScopeList, raw, 'GET /me/scopes');
}

// -------------------------------------------------------------- engagements

export async function listEngagements(
  firmId: string,
  query: Partial<EngagementListQuery>,
  signal?: AbortSignal,
): Promise<EngagementList> {
  const raw = await apiFetch<unknown>(withQuery(`/ca-firms/${firmId}/clients`, query), {
    acting: firmActing(firmId),
    signal,
  });
  return checked(engagementList, raw, 'GET /ca-firms/:firmId/clients');
}

export async function createClient(firmId: string, body: CreateClientBody): Promise<Engagement> {
  const raw = await apiFetch<unknown>(`/ca-firms/${firmId}/clients`, {
    method: 'POST',
    body,
    acting: firmActing(firmId),
  });
  return checked(engagement, raw, 'POST /ca-firms/:firmId/clients');
}

export async function endEngagement(firmId: string, engagementId: string): Promise<Engagement> {
  const raw = await apiFetch<unknown>(`/ca-firms/${firmId}/clients/${engagementId}/end`, {
    method: 'POST',
    acting: firmActing(firmId),
  });
  return checked(engagement, raw, 'POST …/clients/:engagementId/end');
}

export async function listFirmMembers(firmId: string, query: Partial<ListQuery>, signal?: AbortSignal) {
  const raw = await apiFetch<unknown>(withQuery(`/ca-firms/${firmId}/members`, query), {
    acting: firmActing(firmId),
    signal,
  });
  return checked(firmMemberList, raw, 'GET /ca-firms/:firmId/members');
}

/** `PUT …/staff`: replaces the whole set of firm users assigned to the engagement. */
export async function setEngagementStaff(firmId: string, engagementId: string, userIds: string[]): Promise<Engagement> {
  const raw = await apiFetch<unknown>(`/ca-firms/${firmId}/clients/${engagementId}/staff`, {
    method: 'PUT',
    body: { userIds },
    acting: firmActing(firmId),
  });
  return checked(engagement, raw, 'PUT …/clients/:engagementId/staff');
}

// ------------------------------------------------------------ client access

/** The company-side routes name their company, so the header always equals the path (T-0601 AC 9). */
export async function listCompanyAccess(
  companyId: string,
  query: Partial<AccessListQuery>,
  signal?: AbortSignal,
): Promise<z.infer<typeof accessList>> {
  const raw = await apiFetch<unknown>(withQuery(`/companies/${companyId}/access`, query), { companyId, signal });
  return checked(accessList, raw, 'GET /companies/:id/access');
}

export async function revokeAccess(companyId: string, engagementId: string): Promise<AccessEntry> {
  const raw = await apiFetch<unknown>(`/companies/${companyId}/access/${engagementId}/revoke`, {
    method: 'POST',
    companyId,
  });
  return checked(accessEntry, raw, 'POST …/access/:engagementId/revoke');
}

export async function restoreAccess(companyId: string, engagementId: string): Promise<AccessEntry> {
  const raw = await apiFetch<unknown>(`/companies/${companyId}/access/${engagementId}/restore`, {
    method: 'POST',
    companyId,
  });
  return checked(accessEntry, raw, 'POST …/access/:engagementId/restore');
}

/** `GET /companies/:id`: one company plus how the caller reaches it (the switcher's trigger label after a reload). */
export async function getCompanyWithVia(companyId: string, signal?: AbortSignal): Promise<CompanyWithVia> {
  const raw = await apiFetch<unknown>(`/companies/${companyId}`, { acting: null, signal });
  return checked(companyWithVia, raw, 'GET /companies/:id');
}

// ---------------------------------------------------------------- year-end board (T-2006)

/** `GET /practice/year-end/status`: every client the caller may see, with the state of one financial year. */
export async function getPracticeYearEnd(firmId: string, query: Partial<PracticeYearEndQuery>, signal?: AbortSignal): Promise<PracticeYearEndResponse> {
  const raw = await apiFetch<unknown>(withQuery('/practice/year-end/status', query), { acting: firmActing(firmId), signal });
  return checked(practiceYearEndResponse, raw, 'GET /practice/year-end/status');
}

// ---------------------------------------------------------------- client overview (T-2621 to T-2623)

/** `GET /practice/clients/summary`: one row per client the caller may see, with the state of every kind of work. */
export async function getPracticeClientSummary(firmId: string, query: Partial<PracticeClientSummaryQuery>, signal?: AbortSignal): Promise<PracticeClientSummaryResponse> {
  const raw = await apiFetch<unknown>(withQuery('/practice/clients/summary', query), { acting: firmActing(firmId), signal });
  return checked(practiceClientSummaryResponse, raw, 'GET /practice/clients/summary');
}

/** `GET /practice/clients/bank-accounts`: whose statements the caller may upload, and into which account. */
export async function getPracticeBankAccounts(firmId: string, signal?: AbortSignal): Promise<PracticeClientBankAccounts> {
  const raw = await apiFetch<unknown>('/practice/clients/bank-accounts', { acting: firmActing(firmId), signal });
  return checked(practiceClientBankAccounts, raw, 'GET /practice/clients/bank-accounts');
}

/** `GET /practice/clients/statement-uploads`: the statement files of every client the caller may see, newest first. */
export async function getPracticeStatementUploads(firmId: string, query: Partial<PracticeStatementUploadsQuery>, signal?: AbortSignal): Promise<PracticeStatementUploadsResponse> {
  const raw = await apiFetch<unknown>(withQuery('/practice/clients/statement-uploads', query), { acting: firmActing(firmId), signal });
  return checked(practiceStatementUploadsResponse, raw, 'GET /practice/clients/statement-uploads');
}
