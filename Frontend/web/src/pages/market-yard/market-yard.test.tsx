import type { YardBillDetail, YardBillPreviewBody, YardChargeView, YardLotDetail, YardSaleView } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { YardBillPage } from './YardBillPage.js';
import { YardChargesPage } from './YardChargesPage.js';
import { YardLotPage } from './YardLotPage.js';
import { YardMakeBillPage } from './YardMakeBillPage.js';
import { YardToBillPage } from './YardToBillPage.js';
import type { SentRequest } from '../../shared/testing/moduleTestUtils.js';
import { onePage, refusal, renderModulePage, testParty } from '../../shared/testing/moduleTestUtils.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const seller = { id: id(1), name: 'Ramesh Patil' };
const buyer = { id: id(2), name: 'Shree Traders' };
const sale = (n: number, over: Partial<YardSaleView> = {}): YardSaleView => ({
  id: id(n), lot: { id: id(10), code: 'LOT-00001' }, date: '2026-12-01', seller, buyer, item: { id: id(3), name: 'Wheat' }, bags: 10, weight: '500', rate: '2000', ratePerKg: 100, amount: '10000.00', buyerBill: null, sellerBill: null, version: 1, ...over,
});
const lot: YardLotDetail = { id: id(10), code: 'LOT-00001', date: '2026-12-01', seller, item: { id: id(3), name: 'Wheat' }, bags: 30, weight: '1500', soldBags: 10, soldWeight: '500', soldAmount: '10000.00', status: 'open', version: 2, vehicle: null, note: null, sales: [sale(20)] };
const charge = (n: number, over: Partial<YardChargeView> = {}): YardChargeView => ({ id: id(n), name: 'Commission', side: 'buyer', basis: 'percent', rate: '2', treatment: 'income', ledger: { id: id(90), name: 'Commission' }, status: 'active', version: 1, ...over });
const figures = { bags: 10, weight: '500', goods: '10000.00', charges: [{ chargeId: id(30), name: 'Commission', basis: 'percent' as const, rate: '2', amount: '200.00', treatment: 'income' as const }], chargesTotal: '200.00', total: '10200.00' };
const bill: YardBillDetail = { id: id(40), code: 'YB-00001', side: 'buyer', date: '2026-12-02', party: buyer, voided: false, version: 1, note: null, voidReason: null, voucherId: null, sales: [sale(20)], ...figures };
const all = ['sales.view', 'sales.create', 'sales.edit', 'sales.approve', 'sales.delete'];
afterEach(() => vi.unstubAllGlobals());

describe('one lot', () => {
  const at = { path: `/market-yard/lots/${id(10)}`, route: '/market-yard/lots/:id' };

  it('starts a sale from the bags that are left', async () => {
    const page = await renderModulePage(<YardLotPage />, { ...at, permissions: all, api: { [`GET /market-yard/lots/${id(10)}`]: lot, 'GET /masters/parties': onePage([testParty(id(2), 'Shree Traders')]), [`POST /market-yard/lots/${id(10)}/sales`]: lot } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Record sale' }));
    const form = within(await screen.findByRole('dialog'));
    expect(form.getByLabelText(/^Bags/)).toHaveValue('20');
    await user.click(form.getByRole('combobox', { name: /^Buyer/ }));
    await user.click(await screen.findByRole('option', { name: /Shree Traders/ }));
    await user.type(form.getByLabelText(/^Weight/), '1010');
    await user.type(form.getByLabelText(/^Rate(?! is)/), '2100');
    await user.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(page.sent()).toHaveLength(1));
    expect(page.sent()[0]!.body).toMatchObject({ buyerId: id(2), bags: 20, weight: '1010', rate: '2100', ratePerKg: 100, version: 2 });
  });

  it('keeps a billed sale and a sold lot from being undone', async () => {
    const billed = { ...lot, sales: [sale(20, { buyerBill: { id: id(40), code: 'YB-00001' } })] };
    await renderModulePage(<YardLotPage />, { ...at, permissions: all, api: { [`GET /market-yard/lots/${id(10)}`]: billed } });
    expect(await screen.findByRole('link', { name: 'YB-00001' })).toHaveAttribute('href', `/market-yard/bills/${id(40)}`);
    for (const name of ['Undo', 'Cancel lot']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
  });
});

describe('making a bill', () => {
  const at = { path: `/market-yard/to-bill/buyer/${id(2)}`, route: '/market-yard/to-bill/:side/:partyId' };
  const api = {
    'GET /market-yard/unbilled': { data: [sale(20), sale(21)] },
    'GET /market-yard/charges': { data: [charge(30), charge(31, { name: 'Market fee', rate: '1', treatment: 'payable' }), charge(32, { name: 'Seller labour', side: 'seller' })] },
    'POST /market-yard/bills/preview': figures,
    'POST /market-yard/bills': bill,
  };

  it('bills the ticked sales with the charges left on, at the rate typed', async () => {
    const page = await renderModulePage(<YardMakeBillPage />, { ...at, permissions: all, api });
    const user = userEvent.setup();
    expect(await screen.findByText('Bill to Shree Traders')).toBeInTheDocument();
    expect(screen.queryByText('Seller labour')).not.toBeInTheDocument();
    await user.click(screen.getAllByRole('checkbox', { name: 'Include lot LOT-00001' })[1]!);
    await user.click(screen.getByRole('checkbox', { name: 'Charge Market fee' }));
    const rate = screen.getByLabelText('Rate of Commission');
    await user.clear(rate);
    await user.type(rate, '2.5');
    expect(await screen.findByText('₹10,200.00')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Make bill' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Make bill' }));
    await screen.findByTestId('elsewhere');
    const saved = page.sent().find((r: SentRequest) => r.path === '/market-yard/bills')!.body as YardBillPreviewBody;
    expect(saved).toMatchObject({ side: 'buyer', partyId: id(2), saleIds: [id(20)], charges: [{ chargeId: id(30), rate: '2.5' }], note: null });
  });

  it('shows why a bill cannot be made and keeps the button off', async () => {
    await renderModulePage(<YardMakeBillPage />, { ...at, permissions: all, api: { ...api, 'POST /market-yard/bills/preview': () => refusal(409, 'CONFLICT', 'YARD_CHARGES_TOO_HIGH') } });
    expect(await screen.findByText('The charges are more than the goods are worth.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Make bill' })).toBeDisabled();
  });
});

describe('bills to make', () => {
  it('shows who owes and who is owed', async () => {
    await renderModulePage(<YardToBillPage />, { permissions: all, api: { 'GET /market-yard/parties': { data: [{ party: buyer, unbilledCount: 2, unbilledAmount: '20000.00', balance: '500.00' }, { party: seller, unbilledCount: 0, unbilledAmount: '0.00', balance: '-900.00' }] } } });
    expect(await screen.findByText('₹500.00 Dr')).toBeInTheDocument();
    expect(screen.getByText('₹900.00 Cr')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Make bill' })).toHaveLength(1);
  });
});

describe('one bill', () => {
  it('can be cancelled with a reason, then says it is cancelled', async () => {
    let current = bill;
    const cancel = () => (current = { ...bill, voided: true, voidReason: 'Wrong rate' });
    const page = await renderModulePage(<YardBillPage />, { path: `/market-yard/bills/${id(40)}`, route: '/market-yard/bills/:id', permissions: all, api: { [`GET /market-yard/bills/${id(40)}`]: () => current, [`POST /market-yard/bills/${id(40)}/void`]: cancel } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Cancel bill' }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.type(dialog.getByLabelText(/^Reason/), 'Wrong rate');
    await user.click(dialog.getByRole('button', { name: 'Cancel bill' }));
    await waitFor(() => expect(page.sent()[0]?.body).toEqual({ reason: 'Wrong rate', version: 1 }));
    expect(await screen.findByText('This bill is cancelled: Wrong rate')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel bill' })).not.toBeInTheDocument();
  });
});

describe('charges', () => {
  it('adds one, with the rate as typed', async () => {
    const page = await renderModulePage(<YardChargesPage />, { permissions: all, api: { 'GET /market-yard/charges': { data: [] }, 'POST /market-yard/charges': charge(30) } });
    const user = userEvent.setup();
    await user.click((await screen.findAllByRole('button', { name: 'Add charge' }))[0]!);
    const form = within(await screen.findByRole('dialog'));
    await user.type(form.getByLabelText(/^Name/), 'Commission');
    await user.type(form.getByLabelText(/^Rate/), '2');
    await user.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(page.sent()).toHaveLength(1));
    expect(page.sent()[0]!.body).toMatchObject({ name: 'Commission', side: 'buyer', basis: 'percent', rate: '2', treatment: 'income', ledgerId: null });
  });
});
