import type { PortalSummaryView, PortalUploadListResponse, PortalUploadView, PracticeCustomerListResponse, PracticeCustomerView, PracticeUploadListResponse } from '@books/shared';

import { ID } from './practiceClientFixtures.js';

/** Test-only data for the customer portal. */
const NO_KINDS = { sales_bill: 0, purchase_bill: 0, expense: 0, bank_statement: 0, other: 0 };

export const paper = (n: number, patch: Partial<PortalUploadView> = {}): PortalUploadView => ({
  id: ID(n),
  kind: 'purchase_bill',
  period: '2026-11',
  note: null,
  fileName: `bill-${n}.pdf`,
  contentType: 'application/pdf',
  sizeBytes: 1000,
  status: 'new',
  statusReason: null,
  statusAt: null,
  used: null,
  source: 'app',
  uploadedBy: { id: ID(90), name: 'Ramesh Patel', kind: 'person' },
  createdAt: '2026-12-02T08:00:00.000Z',
  canRemove: true,
  ...patch,
});

export const paperList = (data: PortalUploadView[]): PortalUploadListResponse => ({ data, page: 1, pageSize: 25, total: data.length, totalPages: 1, counts: { new: data.length, done: 4, resend: 1 } });

export const firmPaperList = (rows: { paper: PortalUploadView; company: { id: string; name: string } }[]): PracticeUploadListResponse => ({
  data: rows.map(({ paper: { canRemove: _canRemove, ...rest }, company }) => ({ ...rest, company })),
  page: 1,
  pageSize: 25,
  total: rows.length,
  totalPages: 1,
  counts: { new: rows.length, done: 4, resend: 1 },
});

export const papersSummary = (patch: Partial<PortalSummaryView> = {}): PortalSummaryView => ({
  accountant: 'Sharma & Co',
  counts: { new: 1, done: 4, resend: 1 },
  months: [
    { period: '2026-12', kinds: NO_KINDS },
    { period: '2026-11', kinds: { ...NO_KINDS, purchase_bill: 3 } },
  ],
  ...patch,
});

export const customer = (n: number, patch: Partial<PracticeCustomerView> = {}): PracticeCustomerView => ({
  id: ID(n),
  name: `Customer ${n}`,
  gstin: null,
  size: null,
  logins: 0,
  lastSignInAt: null,
  newPapers: 0,
  sent: NO_KINDS,
  lastPaperAt: null,
  ...patch,
});

export const customerList = (data: PracticeCustomerView[]): PracticeCustomerListResponse => ({
  data,
  page: 1,
  pageSize: 25,
  total: data.length,
  totalPages: 1,
  totals: { customers: 640, newPapers: 31, withNewPapers: 12, nothingSent: 203, noLogin: 87 },
});
