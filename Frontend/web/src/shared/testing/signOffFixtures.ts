import type { MonthItemView, MonthView, PortalMonthsView, SignOffDetailView, SignOffListResponse, SignOffView } from '@books/shared';

import { ID } from './practiceClientFixtures.js';

/** Test-only data for the monthly paper list and sign-off. */
export const monthItem = (kind: MonthItemView['kind'], patch: Partial<MonthItemView> = {}): MonthItemView => ({ kind, state: 'missing', papers: 0, note: null, markedAt: null, markedByName: null, ...patch });

export const month = (patch: Partial<MonthView> = {}): MonthView => ({
  period: '2026-11',
  dueOn: '2026-12-05',
  state: 'late',
  items: [monthItem('sales_bill', { state: 'sent', papers: 3 }), monthItem('purchase_bill'), monthItem('bank_statement', { state: 'again', papers: 1, note: 'Page 2 is missing.' })],
  ...patch,
});

export const monthsView = (patch: Partial<PortalMonthsView> = {}): PortalMonthsView => ({
  accountant: 'Sharma & Co',
  on: true,
  list: { mode: 'firm', kinds: ['sales_bill', 'purchase_bill', 'bank_statement'], dueDay: 5, startMonth: '2026-10' },
  months: [month()],
  can: { mark: true, askAgain: false, changeList: false },
  ...patch,
});

export const signOff = (n: number, patch: Partial<SignOffView> = {}): SignOffView => ({
  id: ID(n),
  company: { id: ID(21), name: 'Patel Stores' },
  kind: 'gstr3b',
  period: '2026-11',
  dateFrom: '2026-11-01',
  dateTo: '2026-11-30',
  status: 'waiting',
  approvalVoid: false,
  message: 'Please look at the tax to pay.',
  dueOn: '2026-12-20',
  firmName: 'Sharma & Co',
  requestedByName: 'Asha Sharma',
  requestedAt: '2026-12-12T06:00:00.000Z',
  decidedByName: null,
  decidedAt: null,
  decisionNote: null,
  endedAt: null,
  ...patch,
});

export const signOffDetail = (patch: Partial<SignOffDetailView> = {}): SignOffDetailView => ({
  ...signOff(1),
  figures: { highlights: [{ key: 'taxDue', amount: '18000.00' }, { key: 'toPay', amount: '6000.00' }], sections: [{ key: 'toPay', rows: [{ key: 'cgst', amount: '3000.00' }, { key: 'sgst', amount: '3000.00' }] }] },
  can: { decide: true, cancel: false, askAgain: false },
  ...patch,
});

export const signOffList = (data: SignOffView[], ask = false): SignOffListResponse => ({
  data,
  page: 1,
  pageSize: 25,
  total: data.length,
  totalPages: 1,
  counts: { waiting: data.filter((s) => s.status === 'waiting').length, approved: 7, changes_asked: 0, cancelled: 0, outdated: 0 },
  can: { ask },
});

/** The body of the last request of this method whose address ends so. */
export function bodySent(fetchMock: { mock: { calls: unknown[][] } }, method: string, pathEnd: string): unknown {
  const call = fetchMock.mock.calls.findLast(([url, init]) => String(url).endsWith(pathEnd) && (init as RequestInit | undefined)?.method === method);
  const body = (call?.[1] as RequestInit | undefined)?.body;
  return typeof body === 'string' ? JSON.parse(body) : undefined;
}
