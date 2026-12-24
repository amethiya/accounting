import { caBalanceSheetResponse } from '@books/shared';
import type { CaBalanceSheetResponse, CaFormatHeadBody, CaFormatNoteBody } from '@books/shared';

import { assertAccountingShape, buildAccountingQuery } from './accounting.js';
import { apiFetch } from './client.js';

/** The balance sheet in the CA format (T-5801), and the two things a person decides about it. */
export const caBalanceSheetKeys = {
  all: (companyKey: string) => ['reports', companyKey, 'balance-sheet-ca'] as const,
  asOf: (companyKey: string, asOf: string) => ['reports', companyKey, 'balance-sheet-ca', asOf] as const,
};

export async function getCaBalanceSheet(asOf: string): Promise<CaBalanceSheetResponse> {
  const data = await apiFetch<CaBalanceSheetResponse>(`/reports/balance-sheet-ca${buildAccountingQuery({ asOf })}`);
  assertAccountingShape('GET /reports/balance-sheet-ca', caBalanceSheetResponse, data);
  return data;
}

export async function moveCaLedger(body: CaFormatHeadBody): Promise<void> {
  await apiFetch<unknown>('/reports/balance-sheet-ca/heads', { method: 'PUT', body });
}

export async function saveCaNote(body: CaFormatNoteBody): Promise<void> {
  await apiFetch<unknown>('/reports/balance-sheet-ca/notes', { method: 'PUT', body });
}
