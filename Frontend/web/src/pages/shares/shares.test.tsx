import type { ScripView, ShareGains, ShareHoldings, ShareTradeView } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ShareGainsPage } from './ShareGainsPage.js';
import { ShareHoldingsPage } from './ShareHoldingsPage.js';
import { ShareTradesPage } from './ShareTradesPage.js';
import { onePage, refusal, renderModulePage, testParty } from '../../shared/testing/moduleTestUtils.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const scrip: ScripView = { id: id(1), name: 'Tata Steel', symbol: 'TATASTEEL', isin: 'INE081A01020', kind: 'listed', longTermMonths: 12, price: '120', priceDate: '2026-12-01', status: 'active', version: 3 };
const holdings: ShareHoldings = {
  data: [{ scrip, portfolio: 'investment', quantity: '10', cost: '1000.00', averageCost: '100', value: '1200.00', gain: '200.00', lots: [{ date: '2026-05-01', quantity: '10', cost: '1000.00', longTermFrom: '2027-05-02' }] }],
  totals: { cost: '1500.00', pricedCost: '1000.00', value: '1200.00', gain: '200.00', withoutPrice: 1 },
};
const trade: ShareTradeView = {
  id: id(2), code: 'SH-00001', kind: 'buy', portfolio: 'investment', date: '2026-05-01', scrip: { id: id(1), name: 'Tata Steel' }, quantity: '10', rate: '99', sellRate: null, splitFrom: null, splitTo: null,
  amount: '990.00', charges: '10.00', stt: '0.00', tds: '0.00', broker: { id: id(5), name: 'Zenith Broking' }, reference: null, note: null, voucherId: null, version: 1,
};
const all = ['accounting.view', 'accounting.create', 'accounting.edit', 'accounting.approve', 'accounting.delete'];
const lists = { 'GET /shares/trades': onePage([trade]), 'GET /shares/scrips': onePage([scrip]), 'GET /masters/parties': onePage([testParty(id(5), 'Zenith Broking')]) };
afterEach(() => vi.unstubAllGlobals());

async function openForm(api: Record<string, unknown>) {
  const page = await renderModulePage(<ShareTradesPage />, { permissions: all, api: { ...lists, ...api } });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Record trade' }));
  const form = within(await screen.findByRole('dialog'));
  const pick = async (label: RegExp, option: RegExp) => {
    await user.click(form.getByRole('combobox', { name: label }));
    await user.click(await screen.findByRole('option', { name: option }));
  };
  return { page, user, form, pick };
}

describe('recording a trade', () => {
  it('sends a purchase through the broker', async () => {
    const { page, user, form, pick } = await openForm({ 'POST /shares/trades': trade });
    await pick(/^Company or fund/, /Tata Steel/);
    await user.type(form.getByLabelText(/^Quantity/), '10');
    await user.type(form.getByLabelText(/^Rate/), '99');
    await user.type(form.getByLabelText(/^Brokerage/), '10');
    await pick(/^Broker$|^Broker\b(?!age)/, /Zenith/);
    await user.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(page.sent()).toHaveLength(1));
    expect(page.sent()[0]!.body).toMatchObject({ kind: 'buy', scripId: id(1), portfolio: 'investment', quantity: '10', rate: '99', charges: '10.00', stt: '0', brokerId: id(5), moneyLedgerId: null });
  });

  it('asks only what a bonus needs, and shows why the server refused', async () => {
    const { page, user, form, pick } = await openForm({ 'POST /shares/trades': refusal(409, 'CONFLICT', 'SHARES_NOT_ENOUGH', { params: { name: 'Tata Steel', available: '0', date: '2026-04-05' } }) });
    await pick(/^What happened/, /^Bonus shares/);
    for (const gone of [/^Rate/, /^Brokerage/, /^Broker$/]) expect(form.queryByLabelText(gone)).not.toBeInTheDocument();
    await pick(/^Company or fund/, /Tata Steel/);
    await user.type(form.getByLabelText(/^Quantity/), '5');
    await user.click(form.getByRole('button', { name: 'Save' }));
    expect(await form.findByText('Only 0 of "Tata Steel" was held on 05-04-2026.')).toBeInTheDocument();
    expect(page.sent()[0]!.body).toMatchObject({ kind: 'bonus', quantity: '5' });
    expect(page.sent()[0]!.body).not.toHaveProperty('rate');
  });

  it('makes a same-day trade trading stock, with two rates', async () => {
    const { form, pick } = await openForm({});
    await pick(/^What happened/, /^Same-day trade/);
    expect(form.getByRole('combobox', { name: /^Held as/ })).toHaveTextContent('Trading stock');
    expect(form.getByRole('combobox', { name: /^Held as/ })).toBeDisabled();
    expect(form.getByLabelText(/^Buying rate/)).toBeInTheDocument();
    expect(form.getByLabelText(/^Selling rate/)).toBeInTheDocument();
  });
});

describe('trades list', () => {
  it('asks for a reason before undoing a trade', async () => {
    const page = await renderModulePage(<ShareTradesPage />, { permissions: all, api: { ...lists, [`POST /shares/trades/${id(2)}/undo`]: trade } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.type(dialog.getByLabelText(/^Reason/), 'Wrong rate');
    await user.click(dialog.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(page.sent()[0]?.body).toEqual({ reason: 'Wrong rate', version: 1 }));
  });

  it('shows a viewer no way to change anything', async () => {
    await renderModulePage(<ShareTradesPage />, { permissions: ['accounting.view'], api: lists });
    await screen.findByText('Tata Steel');
    for (const name of ['Record trade', 'Undo']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
  });
});

describe('holdings', () => {
  it('shows value and gain, says what has no price, and saves a new price', async () => {
    const page = await renderModulePage(<ShareHoldingsPage />, { permissions: all, api: { 'GET /shares/holdings': holdings, [`PUT /shares/scrips/${id(1)}/price`]: scrip } });
    const user = userEvent.setup();
    expect(await screen.findByText(/1 holding has no price/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Update price' }));
    const form = within(await screen.findByRole('dialog'));
    await user.clear(form.getByLabelText(/^Market price/));
    await user.type(form.getByLabelText(/^Market price/), '130.5');
    await user.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(page.sent()[0]?.body).toMatchObject({ price: '130.5', version: 3 }));
  });

  it('lists the purchases behind a holding', async () => {
    await renderModulePage(<ShareHoldingsPage />, { permissions: ['accounting.view'], api: { 'GET /shares/holdings': holdings } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Purchases still held' }));
    expect(await within(await screen.findByRole('dialog')).findByText('02-05-2027')).toBeInTheDocument();
  });
});

describe('profit by year', () => {
  it('shows the totals and warns about shares bought before February 2018', async () => {
    const gains: ShareGains = {
      fyStart: '2026-04-01',
      fyEnd: '2027-03-31',
      rows: [{ id: 'a', code: 'SH-00009', scrip: { id: id(1), name: 'Tata Steel' }, portfolio: 'investment', boughtOn: '2017-01-10', soldOn: '2026-06-01', quantity: '5', proceeds: '900.00', cost: '400.00', gain: '500.00', term: 'long', grandfathered: true }],
      totals: { short: '0.00', long: '500.00', trading: '0.00', intraday: '0.00', dividend: '0.00', tds: '0.00', stt: '1.00' },
    };
    await renderModulePage(<ShareGainsPage />, { permissions: ['accounting.view', 'reports.view'], api: { 'GET /shares/gains': gains } });
    expect(await screen.findByText(/The tax law allows a different cost/)).toBeInTheDocument();
    expect(screen.getByText('Long-term')).toBeInTheDocument();
    expect(screen.getAllByText('₹500.00')).toHaveLength(2);
  });
});
