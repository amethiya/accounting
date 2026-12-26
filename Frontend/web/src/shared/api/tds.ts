import {
  tdsDepositView,
  tdsDepositsResponse,
  tdsDueView,
  tdsEntriesResponse,
  tdsEntryResult,
  tdsHeldInvoicesResponse,
  tdsHeldResponse,
  tdsHeldResult,
  tdsPartiesResponse,
  tdsPendingResponse,
  tdsSectionsResponse,
  tdsSettingsView,
  tdsSummaryView,
} from '@books/shared';
import type {
  CreateTdsDepositBody,
  CreateTdsEntryBody,
  CreateTdsHeldBody,
  SetTdsChallanBody,
  SetTdsHeldProofBody,
  SetTdsPartySectionBody,
  TdsDepositView,
  TdsEntryResult,
  TdsEntryView,
  TdsExclusionBody,
  TdsExclusionParams,
  TdsHeldEntry,
  TdsHeldInvoice,
  TdsHeldResponse,
  TdsKind,
  TdsPartyRow,
  TdsPendingResponse,
  TdsQuarter,
  TdsSection,
  TdsSettingsView,
  TdsSummaryView,
  UpdateTdsSettingsBody,
} from '@books/shared';
import type { z } from 'zod';

import { apiFetch, apiFetchBlob } from './client.js';
import type { BlobDownload } from './client.js';

/** The tax deducted (TDS) and collected (TCS) API (T-4902), all under `/tds`. Parsed with `@books/shared` in dev builds only. */

const CONTRACT_CHECK_ENABLED = import.meta.env.DEV;

function checked<S extends z.ZodTypeAny>(schema: S, raw: unknown, what: string): z.infer<S> {
  if (CONTRACT_CHECK_ENABLED) {
    const result = schema.safeParse(raw);
    if (!result.success) throw new Error(`shared/api/tds.ts: ${what} did not match the shared schema: ${result.error.message}`);
  }
  return raw as z.infer<S>;
}

/** T-6708: what is waiting to be paid, late or still to be recorded today. */
export const getTdsDue = async (signal?: AbortSignal) => checked(tdsDueView, await apiFetch<unknown>('/tds/due', { signal }), 'GET /tds/due');

export interface TdsPeriod {
  kind: TdsKind;
  taxYear: number;
  quarter: TdsQuarter;
}

const periodOf = (p: TdsPeriod): string => `kind=${p.kind}&taxYear=${p.taxYear}&quarter=${p.quarter}`;

export async function getTdsSections(signal?: AbortSignal): Promise<TdsSection[]> {
  return checked(tdsSectionsResponse, await apiFetch<unknown>('/tds/sections', { signal }), 'GET /tds/sections').items;
}

export async function getTdsSettings(signal?: AbortSignal): Promise<TdsSettingsView> {
  return checked(tdsSettingsView, await apiFetch<unknown>('/tds/settings', { signal }), 'GET /tds/settings');
}

export async function putTdsSettings(body: UpdateTdsSettingsBody): Promise<TdsSettingsView> {
  return checked(tdsSettingsView, await apiFetch<unknown>('/tds/settings', { method: 'PUT', body }), 'PUT /tds/settings');
}

export async function getTdsSummary(period: TdsPeriod, signal?: AbortSignal): Promise<TdsSummaryView> {
  return checked(tdsSummaryView, await apiFetch<unknown>(`/tds/summary?${periodOf(period)}`, { signal }), 'GET /tds/summary');
}

export async function getTdsPending(period: TdsPeriod, signal?: AbortSignal): Promise<TdsPendingResponse> {
  return checked(tdsPendingResponse, await apiFetch<unknown>(`/tds/pending?${periodOf(period)}`, { signal }), 'GET /tds/pending');
}

export async function getTdsEntries(period: TdsPeriod, signal?: AbortSignal): Promise<TdsEntryView[]> {
  return checked(tdsEntriesResponse, await apiFetch<unknown>(`/tds/entries?${periodOf(period)}`, { signal }), 'GET /tds/entries').items;
}

export async function getTdsDeposits(period: TdsPeriod, signal?: AbortSignal): Promise<TdsDepositView[]> {
  return checked(tdsDepositsResponse, await apiFetch<unknown>(`/tds/deposits?${periodOf(period)}`, { signal }), 'GET /tds/deposits').items;
}

export async function getTdsParties(kind: TdsKind, taxYear: number, signal?: AbortSignal): Promise<TdsPartyRow[]> {
  return checked(tdsPartiesResponse, await apiFetch<unknown>(`/tds/parties?kind=${kind}&taxYear=${taxYear}`, { signal }), 'GET /tds/parties').items;
}

export async function putTdsPartySection(partyId: string, body: SetTdsPartySectionBody): Promise<void> {
  await apiFetch<unknown>(`/tds/parties/${partyId}`, { method: 'PUT', body });
}

export async function excludeTdsDocument(body: TdsExclusionBody): Promise<void> {
  await apiFetch<unknown>('/tds/exclusions', { method: 'POST', body });
}

export async function includeTdsDocument(p: TdsExclusionParams): Promise<void> {
  await apiFetch<unknown>(`/tds/exclusions/${p.kind}/${p.sourceType}/${p.sourceId}`, { method: 'DELETE' });
}

export async function createTdsEntry(body: CreateTdsEntryBody): Promise<TdsEntryResult> {
  return checked(tdsEntryResult, await apiFetch<unknown>('/tds/entries', { method: 'POST', body }), 'POST /tds/entries');
}

export async function matchTdsEntry(id: string): Promise<TdsEntryResult> {
  return checked(tdsEntryResult, await apiFetch<unknown>(`/tds/entries/${id}/match`, { method: 'POST' }), 'POST /tds/entries/:id/match');
}

export async function cancelTdsEntry(id: string, reason: string): Promise<TdsEntryResult> {
  return checked(tdsEntryResult, await apiFetch<unknown>(`/tds/entries/${id}/cancel`, { method: 'POST', body: { reason } }), 'POST /tds/entries/:id/cancel');
}

export async function createTdsDeposit(body: CreateTdsDepositBody): Promise<TdsDepositView> {
  return checked(tdsDepositView, await apiFetch<unknown>('/tds/deposits', { method: 'POST', body }), 'POST /tds/deposits');
}

export async function putTdsChallan(id: string, body: SetTdsChallanBody): Promise<TdsDepositView> {
  return checked(tdsDepositView, await apiFetch<unknown>(`/tds/deposits/${id}/challan`, { method: 'PUT', body }), 'PUT /tds/deposits/:id/challan');
}

export async function cancelTdsDeposit(id: string, reason: string): Promise<TdsDepositView> {
  return checked(tdsDepositView, await apiFetch<unknown>(`/tds/deposits/${id}/cancel`, { method: 'POST', body: { reason } }), 'POST /tds/deposits/:id/cancel');
}

/** `confirmed=true` is sent because the UI calls this only from the confirm dialog (HANDOFF section 9.4). */
export function exportTdsQuarter(p: TdsPeriod): Promise<BlobDownload> {
  return apiFetchBlob('/tds/export', { kind: p.kind, taxYear: String(p.taxYear), quarter: p.quarter, confirmed: 'true' });
}

// Tax that customers held back before paying us (T-5502).

export async function getTdsHeld(taxYear: number, signal?: AbortSignal): Promise<TdsHeldResponse> {
  return checked(tdsHeldResponse, await apiFetch<unknown>(`/tds/held-back?taxYear=${taxYear}`, { signal }), 'GET /tds/held-back');
}

export async function getTdsHeldInvoices(partyId: string, signal?: AbortSignal): Promise<TdsHeldInvoice[]> {
  return checked(tdsHeldInvoicesResponse, await apiFetch<unknown>(`/tds/held-back/invoices?partyId=${partyId}`, { signal }), 'GET /tds/held-back/invoices').items;
}

const held = async (method: 'POST' | 'PUT', path: string, body?: unknown): Promise<TdsHeldEntry> =>
  checked(tdsHeldResult, await apiFetch<unknown>(`/tds/held-back${path}`, { method, body }), `${method} /tds/held-back${path}`).entry;

export const createTdsHeld = (body: CreateTdsHeldBody) => held('POST', '', body);
export const putTdsHeldProof = (id: string, body: SetTdsHeldProofBody) => held('PUT', `/${id}/proof`, body);
export const matchTdsHeld = (id: string) => held('POST', `/${id}/match`);
export const cancelTdsHeld = (id: string, reason: string) => held('POST', `/${id}/cancel`, { reason });

/** `confirmed=true` is sent because the UI calls this only from the confirm dialog (HANDOFF section 9.4). */
export function exportTdsHeld(taxYear: number): Promise<BlobDownload> {
  return apiFetchBlob('/tds/held-back/export', { taxYear: String(taxYear), confirmed: 'true' });
}

export const tdsKeys = {
  company: (companyKey: string) => ['tds', companyKey] as const,
  sections: (companyKey: string) => ['tds', companyKey, 'sections'] as const,
  settings: (companyKey: string) => ['tds', companyKey, 'settings'] as const,
  held: (companyKey: string, taxYear: number) => ['tds', companyKey, 'held', taxYear] as const,
  heldInvoices: (companyKey: string, partyId: string) => ['tds', companyKey, 'held-invoices', partyId] as const,
  parties: (companyKey: string, kind: TdsKind, taxYear: number) => ['tds', companyKey, 'parties', kind, taxYear] as const,
  period: (companyKey: string, what: 'summary' | 'pending' | 'entries' | 'deposits', p: TdsPeriod) => ['tds', companyKey, what, p.kind, p.taxYear, p.quarter] as const,
};
