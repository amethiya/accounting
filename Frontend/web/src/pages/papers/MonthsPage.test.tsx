import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MonthsPage } from './MonthsPage.js';
import { asDesktop, stubRequests } from '../../shared/testing/practiceClientFixtures.js';
import { renderPage } from '../../shared/testing/renderPage.js';
import { bodySent, month, monthItem, monthsView } from '../../shared/testing/signOffFixtures.js';
import { signIn } from '../../shared/testing/yearEndFixtures.js';

const open = () => renderPage(<MonthsPage />, '/papers/months', '/papers/months');

describe('MonthsPage', () => {
  beforeEach(() => asDesktop());
  afterEach(() => vi.unstubAllGlobals());

  it('shows what is in, what is missing and what the accountant wrote', async () => {
    signIn(['portal.view', 'portal.create']);
    stubRequests({ 'GET /portal/months': () => monthsView() });
    await open();
    expect(await screen.findByText('November 2026')).toBeInTheDocument();
    expect(screen.getByText('What Sharma & Co needs every month, and what is still missing.')).toBeInTheDocument();
    expect(screen.getByText('Late')).toBeInTheDocument();
    expect(screen.getByText('Page 2 is missing.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /I have everything/ })).not.toBeInTheDocument();
  });

  it('lets the customer say that is all, and that there is nothing this month', async () => {
    const user = userEvent.setup();
    signIn(['portal.view', 'portal.create']);
    stubRequests({ 'GET /portal/months': () => monthsView(), 'POST /portal/months/mark': () => monthsView() });
    await open();
    await user.click(await screen.findByRole('button', { name: 'That is all: Sales bills, November 2026' }));
    await waitFor(() => expect(bodySent(vi.mocked(fetch), 'POST', '/portal/months/mark')).toEqual({ state: 'all', period: '2026-11', kind: 'sales_bill' }));
    await user.click(await screen.findByRole('button', { name: 'Nothing this month: Purchase bills, November 2026' }));
    await waitFor(() => expect(bodySent(vi.mocked(fetch), 'POST', '/portal/months/mark')).toEqual({ state: 'none', period: '2026-11', kind: 'purchase_bill' }));
  });

  it('opens the send window with the kind and the month already chosen', async () => {
    const user = userEvent.setup();
    signIn(['portal.view', 'portal.create']);
    stubRequests({ 'GET /portal/months': () => monthsView() });
    await open();
    await user.click(await screen.findByRole('button', { name: 'Send: Purchase bills, November 2026' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('radio', { name: /Purchase bills/ })).toBeChecked();
  });

  it('lets the accountant ask for what is missing, and needs a reason', async () => {
    const user = userEvent.setup();
    signIn(['portal.view', 'portal.edit', 'portal.approve']);
    const items = [monthItem('sales_bill', { state: 'all', papers: 3 })];
    stubRequests({ 'GET /portal/months': () => monthsView({ months: [month({ state: 'complete', items })], can: { mark: true, askAgain: true, changeList: true } }), 'POST /portal/months/mark': () => monthsView() });
    await open();
    expect(await screen.findByText('Everything is in')).toBeInTheDocument();
    expect(screen.getByText('This customer gets the same list as your other customers.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Something is missing: Sales bills, November 2026' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('textbox'), 'Bills after the 20th');
    await user.click(within(dialog).getByRole('button', { name: 'Ask the customer' }));
    await waitFor(() => expect(bodySent(vi.mocked(fetch), 'POST', '/portal/months/mark')).toEqual({ state: 'again', period: '2026-11', kind: 'sales_bill', note: 'Bills after the 20th' }));
  });

  it('says so when nothing is asked for', async () => {
    signIn(['portal.view', 'portal.create']);
    stubRequests({ 'GET /portal/months': () => monthsView({ on: false, months: [] }) });
    await open();
    expect(await screen.findByText('No monthly list yet')).toBeInTheDocument();
  });
});
