import type { SmallBalanceItem, SmallBalanceWriteOff, SmallBalancesResponse } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

import { BankingSmallBalancesPage } from './BankingSmallBalancesPage.js';
import { todayIso } from '../../shared/lib/dates.js';
import { onePage, refusal, renderModulePage } from '../../shared/testing/moduleTestUtils.js';
import { ToastProvider } from '../../shared/ui/index.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const item = (n: number, over: Partial<SmallBalanceItem> = {}): SmallBalanceItem => ({
  targetType: 'sales_invoice', targetId: id(n), number: `INV-${n}`, date: '2026-05-10', partyId: id(50), partyName: 'Asha Traders', total: '1000.00', balance: '2.50', ...over,
});
const done = (over: Partial<SmallBalanceWriteOff> = {}): SmallBalanceWriteOff => ({
  id: id(90), side: 'customers', partyName: 'Asha Traders', date: '2026-06-01', amount: '5.00', ledgerName: 'Discount Allowed', documents: ['INV-1', 'INV-2'], state: 'done', voucherId: id(91), voucherNumber: 'JV-1', ...over,
});
const list = (over: Partial<SmallBalancesResponse> = {}): SmallBalancesResponse => ({ items: [item(1), item(2), item(3, { partyId: id(51), partyName: 'Bharat Foods', balance: '4.00' })], total: '9.00', recent: [], canPost: true, ...over });
const all = ['banking.view', 'banking.edit', 'accounting.create', 'masters.view'];
const LIST = 'GET /banking/small-balances';
const base = { 'GET /masters/ledgers': onePage([]) };
const screenUnderTest = (
  <ToastProvider>
    <BankingSmallBalancesPage />
  </ToastProvider>
);
afterEach(() => vi.unstubAllGlobals());

it('clears every ticked balance together, after one confirm', async () => {
  const page = await renderModulePage(screenUnderTest, { permissions: all, api: { ...base, [LIST]: list(), 'POST /banking/small-balances': { writeOffs: [done(), done({ id: id(92) })], total: '9.00', documents: 3 } } });
  const user = userEvent.setup();
  await screen.findByText('INV-3');
  expect(screen.getByRole('button', { name: 'Clear chosen' })).toBeDisabled();
  await user.click(screen.getAllByRole('checkbox')[0]!);
  await user.click(screen.getByRole('button', { name: 'Clear 3 balances (₹9.00)' }));
  const form = within(await screen.findByRole('dialog'));
  expect(form.getByText('2 vouchers, one for each party')).toBeInTheDocument();
  expect(page.sent()).toHaveLength(0);
  await user.click(form.getByRole('button', { name: 'Clear balances' }));
  await waitFor(() => expect(page.sent()).toHaveLength(1));
  expect(page.sent()[0]!.body).toMatchObject({ side: 'customers', date: todayIso(), post: true, confirmed: true, items: [{ targetId: id(1), balance: '2.50' }, { targetId: id(2) }, { targetId: id(3), balance: '4.00' }] });
  expect(await screen.findByText('3 balances cleared, ₹9.00')).toBeInTheDocument();
});

it('keeps the dialog and its reference when a balance changed meanwhile', async () => {
  const page = await renderModulePage(screenUnderTest, { permissions: all, api: { ...base, [LIST]: list(), 'POST /banking/small-balances': () => refusal(409, 'CONFLICT', 'SMALL_BALANCE_CHANGED', { params: { number: 'INV-1' } }) } });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('checkbox', { name: /INV-1,/ }));
  await user.click(screen.getByRole('button', { name: /^Clear 1 balance / }));
  const form = within(await screen.findByRole('dialog'));
  await user.click(form.getByRole('button', { name: 'Clear balances' }));
  expect(await form.findByText(/The balance of INV-1 has changed/)).toBeInTheDocument();
  await user.click(form.getByRole('button', { name: 'Clear balances' }));
  await waitFor(() => expect(page.sent()).toHaveLength(2));
  const refs = page.sent().map((r) => (r.body as { clientRef: string }).clientRef);
  expect(refs[0]).toBe(refs[1]);
});

it('asks again for the other side and for another limit, and refuses a limit that is too high', async () => {
  const page = await renderModulePage(screenUnderTest, { permissions: all, api: { ...base, [LIST]: list() } });
  const user = userEvent.setup();
  await screen.findByText('INV-3');
  await user.click(screen.getByRole('radio', { name: 'We owe suppliers' }));
  await waitFor(() => expect(page.requests.at(-1)?.query.get('side')).toBe('suppliers'));
  const limit = screen.getByLabelText(/^Show balances up to/);
  await user.clear(limit);
  await user.type(limit, '50');
  await waitFor(() => expect(Number(page.requests.at(-1)?.query.get('upTo'))).toBe(50));
  const calls = page.requests.length;
  await user.clear(limit);
  await user.type(limit, '5000');
  expect(await screen.findByText('Enter an amount from 0.01 to ₹1,000.00.')).toBeInTheDocument();
  expect(page.requests).toHaveLength(calls);
});

it('undoes with a reason and takes a waiting one off its documents', async () => {
  const page = await renderModulePage(screenUnderTest, {
    permissions: all,
    api: { ...base, [LIST]: list({ items: [], total: '0.00', recent: [done({ state: 'waiting' })] }), [`POST /banking/small-balances/${id(90)}/match`]: { writeOff: done() }, [`POST /banking/small-balances/${id(90)}/cancel`]: { writeOff: done({ state: 'cancelled' }) } },
  });
  const user = userEvent.setup();
  expect(await screen.findByText('No small balances')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Take off documents' }));
  expect(await screen.findByText('The documents now show as paid')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Undo' }));
  const ask = within(await screen.findByRole('dialog'));
  await user.type(ask.getByLabelText(/^Reason/), 'Customer will pay');
  await user.click(ask.getByRole('button', { name: 'Undo it' }));
  await waitFor(() => expect(page.sent().at(-1)?.body).toEqual({ reason: 'Customer will pay' }));
});

it('lets a viewer look but not tick', async () => {
  await renderModulePage(screenUnderTest, { permissions: ['banking.view'], api: { [LIST]: list({ recent: [done()] }) } });
  await screen.findByText('INV-3');
  expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
  for (const name of ['Clear chosen', 'Undo']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
});
