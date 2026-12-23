import type { CashItemView, CashPlanView } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CashPlanPage } from './CashPlanPage.js';
import { renderModulePage } from '../../shared/testing/moduleTestUtils.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const plan: CashPlanView = {
  today: '2026-12-23',
  until: '2027-03-22',
  opening: '100000.00',
  closing: '60000.00',
  totalIn: '50000.00',
  totalOut: '90000.00',
  lowest: { date: '2027-01-05', balance: '10000.00' },
  firstBelow: { date: '2027-01-05', balance: '10000.00' },
  lateFromCustomers: { count: 2, amount: '7500.00' },
  settings: { minBalance: '25000.00', customerDelayDays: 0, warn: false, version: 1 },
  days: [
    { date: '2026-12-23', in: '0.00', out: '0.00', balance: '100000.00' },
    { date: '2027-01-05', in: '0.00', out: '90000.00', balance: '10000.00' },
  ],
  weeks: [{ from: '2026-12-23', to: '2026-12-29', in: '0.00', out: '0.00', balance: '100000.00' }],
  entries: [
    { date: '2027-01-05', kind: 'bill', direction: 'out', name: 'Meera Tools', number: 'B-9', refId: id(1), amount: '90000.00', late: false },
    { date: '2027-01-20', kind: 'customer', direction: 'in', name: 'Asha Traders', number: 'INV-4', refId: id(2), amount: '50000.00', late: false },
  ],
};
const rent: CashItemView = {
  id: id(3),
  name: 'Office rent',
  direction: 'out',
  amount: '20000.00',
  repeat: 'month',
  startsOn: '2027-01-01',
  endsOn: null,
  nextOn: '2027-01-01',
  version: 2,
};
const api = { 'GET /cash-plan': plan, 'GET /cash-plan/items': { items: [rent] } };
const all = ['banking.view', 'banking.edit', 'reports.view'];
afterEach(() => vi.unstubAllGlobals());

describe('cash in the next 90 days', () => {
  it('warns on the day the money falls under the limit', async () => {
    await renderModulePage(<CashPlanPage />, { permissions: all, api });
    expect(await screen.findByRole('alert')).toHaveTextContent(/On 05-01-2027 your money falls to .*10,000.*below your limit of .*25,000/);
    expect(screen.getByText(/2 late customer invoices of .*7,500.* are not counted/)).toBeInTheDocument();
  });

  it('says so when the money stays above the limit', async () => {
    await renderModulePage(<CashPlanPage />, { permissions: all, api: { ...api, 'GET /cash-plan': { ...plan, firstBelow: null } } });
    expect(await screen.findByText(/Your money stays above/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows only what goes out when asked', async () => {
    await renderModulePage(<CashPlanPage />, { permissions: all, api });
    const user = userEvent.setup();
    expect(await screen.findByText('Asha Traders')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Going out' }));
    expect(screen.queryByText('Asha Traders')).not.toBeInTheDocument();
    expect(screen.getByText('Meera Tools')).toBeInTheDocument();
  });

  it('adds a regular amount', async () => {
    const page = await renderModulePage(<CashPlanPage />, { permissions: all, api: { ...api, 'POST /cash-plan/items': rent } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Add an amount' }));
    const form = within(await screen.findByRole('dialog'));
    await user.type(form.getByLabelText(/^Name/), 'Salaries');
    await user.type(form.getByLabelText(/^Amount/), '150000');
    await user.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(page.sent()).toHaveLength(1));
    expect(page.sent()[0]!.body).toMatchObject({ name: 'Salaries', direction: 'out', amount: '150000.00', repeat: 'month', endsOn: null });
  });

  it('changes one with its version, and asks before removing it', async () => {
    const page = await renderModulePage(<CashPlanPage />, {
      permissions: all,
      api: { ...api, [`PUT /cash-plan/items/${id(3)}`]: rent, [`POST /cash-plan/items/${id(3)}/remove`]: { items: [] } },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Change' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(page.sent()[0]?.body).toMatchObject({ name: 'Office rent', version: 2 }));
    await user.click(await screen.findByRole('button', { name: 'Remove' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(page.sent()[1]?.body).toEqual({ version: 2 }));
  });

  it('saves the limit', async () => {
    const page = await renderModulePage(<CashPlanPage />, { permissions: all, api: { ...api, 'PUT /cash-plan/settings': plan.settings } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Set limit' }));
    const form = within(await screen.findByRole('dialog'));
    await user.click(form.getByLabelText(/^Send me an alert/));
    await user.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(page.sent()[0]?.body).toEqual({ minBalance: '25000.00', customerDelayDays: 0, warn: true, version: 1 }));
  });

  it('gives a viewer nothing to change', async () => {
    await renderModulePage(<CashPlanPage />, { permissions: ['banking.view'], api });
    await screen.findByText('Office rent');
    for (const name of ['Set limit', 'Add an amount', 'Change', 'Remove']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
  });
});
