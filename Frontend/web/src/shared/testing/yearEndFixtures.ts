import type { FinancialYearView, ItrPackInfo, PracticeYearEndResponse, YearEndCheck, YearEndClosingView, YearEndOverview } from '@books/shared';
import { vi } from 'vitest';

import { jsonResponse, resetSessionForTest } from './sessionTestUtils.js';
import { useSessionStore } from '../model/session.store.js';
import type { ActingContext } from '../model/session.store.js';

/** Test-only data and set-up for the year-end, ITR and practice board screens (T-2011 to T-2013). */
export const FY_ID = '11111111-1111-4111-8111-111111111111';
export const NEXT_FY_ID = '11111111-1111-4111-8111-222222222222';
export const COMPANY_ID = '22222222-2222-4222-8222-222222222222';
export const VOUCHER_ID = '33333333-3333-4333-8333-333333333333';
export const ASHA = '44444444-4444-4444-8444-444444444441';
export const RAVI = '44444444-4444-4444-8444-444444444442';

const FY = { id: FY_ID, label: '2025-26', startDate: '2025-04-01', endDate: '2026-03-31' };

export const check = (code: YearEndCheck['code'], severity: YearEndCheck['severity']): YearEndCheck => ({ code, severity, module: 'accounting', count: 2, amount: null, link: null });

export const closing: YearEndClosingView = {
  id: '55555555-5555-4555-8555-555555555555',
  status: 'closed',
  netProfit: '1000.00',
  closingStock: '0.00',
  transferVoucherId: VOUCHER_ID,
  transferVoucherNumber: 'JV/25-26/0009',
  appropriation: [],
  acknowledgedWarnings: [],
  lockBeforeClose: null,
  lockAfterClose: '2026-03-31',
  note: null,
  closedAt: '2026-12-01T06:00:00.000Z',
  closedByName: 'Meera Shah',
  reopenedAt: null,
  reopenedByName: null,
  reopenReason: null,
};

export function overview(patch: Partial<YearEndOverview> = {}): YearEndOverview {
  return {
    financialYear: FY,
    entityType: 'partnership',
    today: '2026-12-01',
    status: 'open',
    canClose: true,
    canReopen: false,
    practiceControlled: false,
    checks: [],
    result: { netProfit: '1000.00', kind: 'profit', closingStock: '0.00', source: 'live' },
    target: {
      mode: 'capital_split',
      eligibleLedgers: [
        { id: ASHA, name: 'Asha Capital', groupName: 'Capital Account' },
        { id: RAVI, name: 'Ravi Capital', groupName: 'Capital Account' },
      ],
      suggestion: [
        { ledgerId: ASHA, ledgerName: 'Asha Capital', sharePercent: '60.00', amount: '600.00' },
        { ledgerId: RAVI, ledgerName: 'Ravi Capital', sharePercent: '40.00', amount: '400.00' },
      ],
    },
    transferDate: '2026-03-31',
    lock: { current: null, afterClose: '2026-03-31' },
    closing: null,
    history: [],
    ...patch,
  };
}

export const closedOverview = (): YearEndOverview => overview({ status: 'closed', canClose: false, canReopen: true, closing, history: [closing] });

export const years: FinancialYearView[] = [
  { id: NEXT_FY_ID, label: '2026-27', startDate: '2026-04-01', endDate: '2027-03-31', status: 'open', closing: null },
  { ...FY, status: 'closed', closing: { closedAt: closing.closedAt, closedByName: closing.closedByName, transferVoucherId: VOUCHER_ID, transferVoucherNumber: closing.transferVoucherNumber } },
];

export const packInfo = (patch: Partial<ItrPackInfo> = {}): ItrPackInfo => ({
  financialYear: FY,
  assessmentYear: '2026-27',
  provisional: false,
  company: { name: 'Demo Traders', pan: null, gstin: null },
  sections: [
    { key: 'cover', available: true, reason: null, rows: 1 },
    { key: 'balance_sheet', available: true, reason: null, rows: 12 },
    { key: 'statement_summary', available: false, reason: 'no_access', rows: 0 },
  ],
  interestLedgers: [],
  exports: [],
  ...patch,
});

export const board: PracticeYearEndResponse = {
  data: [
    {
      company: { id: COMPANY_ID, name: 'Demo Traders', entityType: 'partnership', pan: 'AAAFD1234A' },
      financialYearId: FY_ID,
      fyLabel: '2025-26',
      yearEnded: true,
      status: 'open',
      closedAt: null,
      closedByName: null,
      lastPack: null,
      lastActivityAt: null,
    },
  ],
  page: 1,
  pageSize: 50,
  total: 1,
  totalPages: 1,
  summary: { clients: 7, closed: 3, open: 2, packExported: 1, packProvisionalOnly: 0, noBooks: 2 },
};

export function signIn(permissions: string[], context: ActingContext = { kind: 'company', companyId: COMPANY_ID }): void {
  resetSessionForTest();
  useSessionStore.setState({
    status: 'authenticated',
    accessToken: 'access-token',
    permissions,
    actingContext: context,
    activeCompanyId: context.kind === 'company' ? context.companyId : null,
  });
}

export interface RecordedCall {
  method: string;
  url: string;
  body: unknown;
}

/** Answers `fetch` by `METHOD /path` (the part after `/api/v1`, without the query) and records every call. */
export function stubApi(routes: Record<string, (call: RecordedCall) => unknown>): RecordedCall[] {
  const calls: RecordedCall[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      const path = (url.split('/api/v1')[1] ?? url).split('?')[0] ?? '';
      const call: RecordedCall = { method: init?.method ?? 'GET', url, body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined };
      calls.push(call);
      const handler = routes[`${call.method} ${path}`];
      if (!handler) return Promise.resolve(jsonResponse(404, { error: { code: 'NOT_FOUND', message: `no stub for ${call.method} ${path}` } }));
      const answer = handler(call);
      return Promise.resolve(answer instanceof Response ? answer : jsonResponse(200, answer));
    }),
  );
  return calls;
}
