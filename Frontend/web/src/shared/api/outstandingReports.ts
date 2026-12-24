import { dueDatesResponse, outstandingBillResponse, outstandingPartyResponse } from '@books/shared';
import type {
  BillBucket,
  DueDatesResponse,
  OutstandingBasis,
  OutstandingBillResponse,
  OutstandingPartyResponse,
  OutstandingSide,
} from '@books/shared';
import type { z } from 'zod';

import { assertAccountingShape, buildAccountingQuery } from './accounting.js';
import { apiFetch } from './client.js';

/**
 * Typed calls for payment tracking (T-1710 #1-#3): receivables and payables outstanding, party-wise or bill-wise, as
 * at any date, and the due-date list. Money stays a decimal string end to end; the page never sums it.
 */

export const outstandingKeys = {
  list: (companyKey: string, side: OutstandingSide, params: object) => ['reports', companyKey, 'outstanding', side, params] as const,
  dueDates: (companyKey: string, params: object) => ['reports', companyKey, 'due-dates', params] as const,
};

/** What a page controls; the server's defaults fill the rest. `asOf` omitted means today. */
export interface OutstandingParams {
  asOf?: string | undefined;
  basis?: OutstandingBasis | undefined;
  partyId?: string | undefined;
  search?: string | undefined;
  overdueOnly?: boolean | undefined;
  minAmount?: string | undefined;
  bucket?: BillBucket | undefined;
  sort?: string | undefined;
  page?: number | undefined;
  pageSize?: number | undefined;
}

export interface DueDatesParams {
  side: OutstandingSide;
  from: string;
  to: string;
  includeOverdue: boolean;
  partyId?: string | undefined;
}

const PATH: Record<OutstandingSide, string> = { receivable: '/reports/receivables', payable: '/reports/payables' };

async function get<T>(path: string, schema: z.ZodTypeAny, params: object): Promise<T> {
  const full = `${path}${buildAccountingQuery(params)}`;
  const data = await apiFetch<T>(full);
  assertAccountingShape(`GET ${path}`, schema, data);
  return data;
}

/** `overdueOnly` is sent only when on (the server's default is off). */
function clean(params: OutstandingParams, view: 'party' | 'bill') {
  const { overdueOnly, ...rest } = params;
  return { ...rest, view, ...(overdueOnly ? { overdueOnly: true } : {}) };
}

export const getOutstandingParties = (side: OutstandingSide, params: OutstandingParams) =>
  get<OutstandingPartyResponse>(PATH[side], outstandingPartyResponse, clean(params, 'party'));

export const getOutstandingBills = (side: OutstandingSide, params: OutstandingParams) =>
  get<OutstandingBillResponse>(PATH[side], outstandingBillResponse, clean(params, 'bill'));

export const getDueDates = (params: DueDatesParams) => get<DueDatesResponse>('/reports/due-dates', dueDatesResponse, params);
