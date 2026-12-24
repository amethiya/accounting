import type { PracticeClientSummaryResponse, PracticeClientSummaryRow, PracticeStatementClient, PracticeStatementUploadsResponse } from '@books/shared';
import { vi } from 'vitest';

import { jsonResponse } from './sessionTestUtils.js';
import type { ActingContext } from '../model/session.store.js';

/** Test-only data for the client overview and the many-clients upload (T-2621 to T-2623). */
export const FIRM_ID = '66666666-6666-4666-8666-666666666666';
export const FIRM_CONTEXT: ActingContext = { kind: 'scope', scopeType: 'ca_firm', scopeId: FIRM_ID };
export const ID = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const alpha: PracticeClientSummaryRow = {
  company: { id: ID(1), name: 'Alpha Traders', gstin: '27AAAPA1234A1Z5' },
  financialYearStartMonth: 4,
  staff: [{ id: ID(91), name: 'Meera Shah' }],
  health: 'attention',
  reasons: ['overdue_tasks', 'gst_overdue'],
  review: { waiting: 3, late: 1 },
  requests: { open: 2, overdue: 0 },
  tasks: { open: 4, overdue: 2, nextDueOn: '2026-12-20' },
  gst: {
    period: '2026-11',
    gstr1: { status: 'filed', filedOn: '2026-12-10', due: '2026-12-11', overdue: false },
    gstr3b: { status: 'open', filedOn: null, due: '2026-12-20', overdue: true },
  },
  yearEnd: { label: '2025-26', status: 'open', ended: true },
  statements: { accounts: 2, accountsWithout: 1, coveredTo: '2026-11-30', reading: 0, attention: 1 },
  lastActivityAt: null,
};

/** The caller may not see this client's requests, tasks or statements, and it has no GSTIN. */
export const beta: PracticeClientSummaryRow = {
  company: { id: ID(2), name: 'Beta Stores', gstin: null },
  financialYearStartMonth: 1,
  staff: [],
  health: 'ok',
  reasons: [],
  review: { waiting: 0, late: 0 },
  requests: null,
  tasks: null,
  gst: null,
  yearEnd: { label: '2025', status: 'closed', ended: true },
  statements: null,
  lastActivityAt: null,
};

export const summary = (rows: PracticeClientSummaryRow[], patch: Partial<PracticeClientSummaryResponse> = {}): PracticeClientSummaryResponse => ({
  data: rows,
  page: 1,
  pageSize: 50,
  total: rows.length,
  totalPages: 1,
  clients: 2,
  counts: { attention: 1, watch: 0, ok: 1, gst_overdue: 1, review: 1, requests: 1, tasks_overdue: 1, statements_attention: 1, year_open: 1, no_staff: 1 },
  visibility: 'all',
  ...patch,
});

export const clients: PracticeStatementClient[] = [
  {
    id: ID(1),
    name: 'Alpha Traders Pvt Ltd',
    accounts: [
      { id: ID(11), name: 'HDFC current', last4: '4321' },
      { id: ID(12), name: 'SBI savings', last4: '8765' },
    ],
  },
  { id: ID(2), name: 'Beta Stores', accounts: [{ id: ID(21), name: 'ICICI current', last4: '2026' }] },
  { id: ID(3), name: 'Gamma & Co', accounts: [] },
];

export const uploads = (data: PracticeStatementUploadsResponse['data'] = []): PracticeStatementUploadsResponse => ({ data, page: 1, pageSize: 20, total: data.length, totalPages: 1 });

export interface SentRequest {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: Record<string, string>;
  form: FormData | null;
}

/** Answers by `METHOD /path` and records the headers and form of each request, which decide whose books it goes to. */
export function stubRequests(routes: Record<string, (request: SentRequest) => unknown>): SentRequest[] {
  const sent: SentRequest[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, init?: RequestInit) => {
      const url = new URL(input);
      const request: SentRequest = {
        method: init?.method ?? 'GET',
        path: url.pathname.split('/api/v1')[1] ?? url.pathname,
        query: url.searchParams,
        headers: init?.headers as Record<string, string>,
        form: init?.body instanceof FormData ? init.body : null,
      };
      sent.push(request);
      const answer = routes[`${request.method} ${request.path}`]?.(request);
      if (answer === undefined) return Promise.resolve(jsonResponse(404, { error: { code: 'NOT_FOUND', message: `no stub for ${request.method} ${request.path}` } }));
      return Promise.resolve(answer instanceof Response ? answer : jsonResponse(200, answer));
    }),
  );
  return sent;
}

/** The desktop table; jsdom has no matchMedia. */
export const asDesktop = (): void => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }));
};
