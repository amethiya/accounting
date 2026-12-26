import type { TradingReport } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TradingItemsPage } from './TradingItemsPage.js';
import { TradingLinesPage } from './TradingLinesPage.js';
import { TradingReportPage } from './TradingReportPage.js';
import { onePage, refusal, renderModulePage } from '../../shared/testing/moduleTestUtils.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const lines = { data: [{ id: id(1), name: 'Garments', status: 'active', itemCount: 1, ledgerCount: 0, version: 2 }] };
const items = onePage([
  { id: id(11), name: 'Shirt', code: 'S1', itemType: 'goods', account: null },
  { id: id(12), name: 'Shoes', code: null, itemType: 'goods', account: { id: id(1), name: 'Garments' } },
]);
const amounts = (sales: string) => ({ openingStock: '0.00', purchases: '100.00', directExpenses: '0.00', sales, directIncome: '0.00', closingStock: '0.00' });
const report: TradingReport = {
  dateFrom: '2026-04-01',
  dateTo: '2027-03-31',
  columns: [
    { id: id(1), name: 'Garments', amounts: amounts('400.00'), grossProfit: '300.00', percent: '75.00' },
    { id: null, name: null, amounts: amounts('0.00'), grossProfit: '-100.00', percent: null },
  ],
  total: { amounts: amounts('400.00'), grossProfit: '200.00', percent: '50.00' },
  costMissingCount: 1,
};
const editor = ['accounting.view', 'accounting.edit'];
afterEach(() => vi.unstubAllGlobals());

describe('trading account report', () => {
  it('shows each line, what is not assigned, and the total', async () => {
    await renderModulePage(<TradingReportPage />, { permissions: ['accounting.view', 'reports.view'], api: { 'GET /trading-accounts/report': report } });
    const row = within((await screen.findByText('Gross profit or loss')).closest('tr')!);
    expect(row.getByText('₹300.00')).toBeInTheDocument();
    expect(row.getByText('-₹100.00')).toBeInTheDocument();
    expect(row.getByText('₹200.00')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Garments' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Not assigned' })).toBeInTheDocument();
    expect(screen.getByText(/1 item has stock without a cost/)).toBeInTheDocument();
  });
});

describe('giving items to a line of business', () => {
  it('sends the ticked items and the chosen line', async () => {
    const page = await renderModulePage(<TradingItemsPage />, { permissions: editor, api: { 'GET /trading-accounts': lines, 'GET /trading-accounts/items': items, 'PUT /trading-accounts/items': { updated: 1 } } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('checkbox', { name: 'Select Shirt' }));
    await user.click(screen.getByRole('combobox', { name: 'Give to' }));
    await user.click(await screen.findByRole('option', { name: 'Garments' }));
    await user.click(screen.getByRole('button', { name: 'Give 1 selected' }));
    await waitFor(() => expect(page.sent()).toHaveLength(1));
    expect(page.sent()[0]!.body).toEqual({ ids: [id(11)], accountId: id(1) });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Give 1 selected' })).not.toBeInTheDocument());
  });

  it('takes items off their line', async () => {
    const page = await renderModulePage(<TradingItemsPage />, { permissions: editor, api: { 'GET /trading-accounts': lines, 'GET /trading-accounts/items': items, 'PUT /trading-accounts/items': { updated: 1 } } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('checkbox', { name: 'Select Shoes' }));
    await user.click(screen.getByRole('combobox', { name: 'Give to' }));
    await user.click(await screen.findByRole('option', { name: 'No line (take off)' }));
    await user.click(screen.getByRole('button', { name: 'Give 1 selected' }));
    await waitFor(() => expect(page.sent()[0]?.body).toEqual({ ids: [id(12)], accountId: null }));
  });

  it('gives a viewer nothing to tick', async () => {
    await renderModulePage(<TradingItemsPage />, { permissions: ['accounting.view'], api: { 'GET /trading-accounts': lines, 'GET /trading-accounts/items': items } });
    await screen.findByText('Shirt');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });
});

describe('lines of business', () => {
  it('adds one, and says why when the server refuses', async () => {
    let full = true;
    const page = await renderModulePage(<TradingLinesPage />, {
      permissions: editor,
      api: { 'GET /trading-accounts': lines, 'POST /trading-accounts': () => (full ? refusal(409, 'CONFLICT', 'TRADING_ACCOUNTS_FULL', { params: { max: 20 } }) : lines.data[0]) },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Add line' }));
    const form = within(await screen.findByRole('dialog'));
    await user.type(form.getByLabelText(/^Name/), 'Footwear');
    await user.click(form.getByRole('button', { name: 'Save' }));
    expect(await form.findByText('You can have at most 20 lines of business.')).toBeInTheDocument();
    full = false;
    await user.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(page.sent()[1]!.body).toEqual({ name: 'Footwear' });
  });
});
