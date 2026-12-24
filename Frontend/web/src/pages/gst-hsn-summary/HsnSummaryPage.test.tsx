import type { Gstr1HsnRow } from '@books/shared';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { HsnSummaryPage } from './HsnSummaryPage.js';
import { renderModulePage } from '../../shared/testing/moduleTestUtils.js';
import type { SentRequest } from '../../shared/testing/moduleTestUtils.js';
import { Gstr1Page } from '../gst-gstr1/index.js';

const PERIOD = '2026-11';
const zero = { taxable: '0.00', igst: '0.00', cgst: '0.00', sgst: '0.00', cess: '0.00' };
const row = (n: number): Gstr1HsnRow => ({
  ...zero, split: null, hsn: String(100000 + n), description: `Item ${n}`, uqc: 'NOS', quantity: '1', rate: '18', totalValue: '1.00',
});
const rows = Array.from({ length: 450 }, (_, i) => row(i + 1));

/** Pages the rows as the API does. */
const hsnSection = ({ query }: SentRequest) => {
  const page = Number(query.get('page'));
  const size = Number(query.get('pageSize'));
  return { section: 'hsn', rows: rows.slice((page - 1) * size, page * size), total: rows.length, totals: { ...zero, section: 'hsn', documentCount: 450, invoiceValue: '450.00' } };
};
const api = {
  'GET /gst/settings': { returnFrequency: 'monthly', itcBasis: 'books', aatoBand: 'upto_5cr', version: 1, updatedAt: '2026-11-01T00:00:00.000Z', updatedBy: null },
  'GET /gst/readiness': { period: PERIOD, registered: true, company: { gstin: '27AAAAA0000A1Z5', stateCode: '27', legalName: 'Demo' }, checks: [] },
  'GET /gst/gstr1/hsn': hsnSection,
};
afterEach(() => vi.unstubAllGlobals());

describe('HSN summary with more rows than one page of the API holds', () => {
  it('shows, totals and searches every row', async () => {
    const view = await renderModulePage(<HsnSummaryPage />, { path: `/gst/hsn-summary?period=${PERIOD}`, route: '/gst/hsn-summary', permissions: ['gst.view'], api });
    expect(await screen.findByText('100450')).toBeInTheDocument();
    expect(screen.getByText('₹450.00')).toBeInTheDocument();
    expect(view.requests.filter((r) => r.path === '/gst/gstr1/hsn').map((r) => r.query.get('page'))).toEqual(['1', '2', '3']);

    await userEvent.setup().type(screen.getByRole('searchbox'), '100449');
    expect(await screen.findByText('100449')).toBeInTheDocument();
    expect(screen.queryByText('100001')).not.toBeInTheDocument();
  });

  it('does the same in the HSN section of GSTR-1, with no pages to turn', async () => {
    await renderModulePage(<Gstr1Page />, { path: `/gst/gstr1?period=${PERIOD}&section=hsn`, route: '/gst/gstr1', permissions: ['gst.view'], api });
    expect(await screen.findByText('100450')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: /page/i })).not.toBeInTheDocument();
  });
});
