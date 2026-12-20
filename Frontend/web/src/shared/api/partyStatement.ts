import { partyStatementResponse } from '@books/shared';
import type { PartyStatementResponse } from '@books/shared';

import { assertAccountingShape, buildAccountingQuery } from './accounting.js';
import { apiFetch } from './client.js';

/**
 * Typed call for the party statement (T-1711 #1): one customer's or supplier's control-ledger statement for a period,
 * with the documents still open at the end date. Money stays a decimal string end to end.
 */

export const partyStatementKeys = {
  detail: (companyKey: string, params: object) => ['reports', companyKey, 'party-statement', params] as const,
};

export interface PartyStatementParams {
  partyId: string;
  dateFrom: string;
  dateTo: string;
  /** Sent only when off (the server's default is on). */
  includeOpenItems: boolean;
  page?: number | undefined;
  pageSize?: number | undefined;
}

export async function getPartyStatement(params: PartyStatementParams): Promise<PartyStatementResponse> {
  const { includeOpenItems, ...rest } = params;
  const path = `/reports/party-statement${buildAccountingQuery({ ...rest, ...(includeOpenItems ? {} : { includeOpenItems: false }) })}`;
  const data = await apiFetch<PartyStatementResponse>(path);
  assertAccountingShape('GET /reports/party-statement', partyStatementResponse, data);
  return data;
}
