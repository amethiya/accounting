import type { FirmMonthListView, PracticeMonthListResponse, PracticeMonthView } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Outlet, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PracticeMonthsPage } from './PracticeMonthsPage.js';
import { FIRM_CONTEXT, FIRM_ID, ID, asDesktop, stubRequests } from '../../shared/testing/practiceClientFixtures.js';
import { renderPage } from '../../shared/testing/renderPage.js';
import { bodySent } from '../../shared/testing/signOffFixtures.js';
import { signIn } from '../../shared/testing/yearEndFixtures.js';

const ALL = ['portal.view', 'portal.create', 'portal.edit', 'portal.approve'];
const row = (n: number, name: string, state: PracticeMonthView['state']): PracticeMonthView => ({ company: { id: ID(n), name }, state, dueOn: '2026-12-05', items: [{ kind: 'sales_bill', state: state === 'complete' ? 'all' : 'missing', papers: 0 }] });
const rows = [row(1, 'Patel Stores', 'late'), row(2, 'Mehta Traders', 'complete')];
const answer = (data: PracticeMonthView[], totals = { open: 0, late: 1, complete: 1, off: 0 }): PracticeMonthListResponse => ({ data, page: 1, pageSize: 25, total: data.length, totalPages: 1, totals });
const list = (patch: Partial<FirmMonthListView> = {}): FirmMonthListView => ({ enabled: true, kinds: ['sales_bill'], dueDay: 5, startMonth: '2026-10', canChange: true, different: 0, ...patch });

const open = () =>
  renderPage(
    <Routes>
      <Route element={<Outlet context={FIRM_ID} />}>
        <Route path="*" element={<PracticeMonthsPage />} />
      </Route>
    </Routes>,
    '/practice/papers/months',
    '/practice/papers/months?month=2026-11',
  );

describe('PracticeMonthsPage', () => {
  beforeEach(() => asDesktop());
  afterEach(() => vi.unstubAllGlobals());

  it('reminds only a customer who is not complete', async () => {
    const user = userEvent.setup();
    signIn(ALL, FIRM_CONTEXT);
    const sent = stubRequests({ 'GET /practice/portal/months': () => answer(rows), 'GET /practice/portal/month-list': () => list(), 'POST /practice/portal/months/remind': () => ({ reminded: 1 }) });
    await open();
    expect(await screen.findByText('Patel Stores')).toBeInTheDocument();
    expect(sent.find((r) => r.path === '/practice/portal/months')!.query.get('period')).toBe('2026-11');
    expect(screen.queryByRole('button', { name: 'Remind Mehta Traders' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remind Patel Stores' }));
    await waitFor(() => expect(bodySent(vi.mocked(fetch), 'POST', '/months/remind')).toEqual({ period: '2026-11', companyIds: [ID(1)] }));
  });

  it('offers to set up the list while nobody is asked for anything, and saves it', async () => {
    const user = userEvent.setup();
    signIn(ALL, FIRM_CONTEXT);
    stubRequests({
      'GET /practice/portal/months': () => answer([row(1, 'Patel Stores', 'off')], { open: 0, late: 0, complete: 0, off: 1 }),
      'GET /practice/portal/month-list': () => list({ enabled: false, kinds: ['sales_bill', 'purchase_bill', 'bank_statement'] }),
      'PUT /practice/portal/month-list': () => list(),
    });
    await open();
    expect(await screen.findByText('Let the app ask your customers every month')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Set up the monthly list' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(bodySent(vi.mocked(fetch), 'PUT', '/month-list')).toMatchObject({ enabled: true, kinds: ['sales_bill', 'purchase_bill', 'bank_statement'], dueDay: 5 }));
  });

  it('gives no reminder button to someone who may only look', async () => {
    signIn(['portal.view'], FIRM_CONTEXT);
    stubRequests({ 'GET /practice/portal/months': () => answer(rows), 'GET /practice/portal/month-list': () => list({ canChange: false }) });
    await open();
    expect(await screen.findByText('Patel Stores')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remind/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'What we ask for' })).not.toBeInTheDocument();
  });
});
