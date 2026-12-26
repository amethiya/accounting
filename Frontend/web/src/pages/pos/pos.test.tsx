import type { PosCounter, PosQuote, PosSaleDetail, PosShiftDetail } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CounterPage } from './CounterPage.js';
import { PosSalePage } from './PosSalePage.js';
import { ShiftPage } from './ShiftPage.js';
import { onePage, refusal, renderModulePage } from '../../shared/testing/moduleTestUtils.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const shift: PosShiftDetail = {
  id: id(1), code: 'SH-00001', person: { id: id(2), name: 'Ravi' }, openedAt: '2026-12-23T04:00:00.000Z', closedAt: null, openingCash: '500.00', expectedCash: null, countedCash: null, difference: null, settled: false,
  note: null, settleReason: null, voucherId: null, totals: null, sales: 3, returns: 0, accounts: [{ id: id(9), name: 'City Bank' }], cashMoves: [],
};
const counter: PosCounter = { shift, methods: ['cash', 'upi'], maxDiscountPercent: '10', pricesIncludeTax: false, ready: true };
const pen = { id: id(10), name: 'Pen', code: '8901', unit: 'NOS', rate: '100', taxRate: '18' };
const quote: PosQuote = { total: '118.00', taxable: '100.00', tax: '18.00', discount: '0.00', roundOff: '0.00', lines: [{ itemId: pen.id, rate: '100.00', total: '118.00' }] };
const sale: PosSaleDetail = {
  id: id(20), kind: 'sale', documentId: id(21), number: 'INV/1', at: '2026-12-23T05:00:00.000Z', customer: 'Walk-in customer', person: 'Ravi', total: '118.00', methods: ['cash'], undone: false,
  shop: { name: 'Meera Stores', address: 'Pune', gstin: '27AAPFU0939F1ZV' }, customerGstin: null, receiptNote: 'Thank you', original: null, reason: null, canUndo: true,
  lines: [{ id: id(22), item: { id: pen.id, name: 'Pen' }, hsnCode: '9608', unit: 'NOS', quantity: '1', rate: '100', discount: '0.00', taxRate: '18', total: '118.00', returnable: '1' }],
  totals: { taxable: '100.00', cgst: '9.00', sgst: '9.00', igst: '0.00', cess: '0.00', discount: '0.00', roundOff: '0.00' },
  tenders: [{ method: 'cash', amount: '118.00', reference: null, documentId: id(23) }], cashReceived: '200.00', change: '82.00', onAccount: '0.00',
};
const api = { 'GET /pos/counter': counter, 'GET /pos/items': { items: [pen], exact: pen.id }, 'POST /pos/quote': quote, 'GET /masters/parties': onePage([]), 'GET /pos/upi-code': { code: null } };
const cashier = ['pos.view', 'pos.create', 'pos.edit'];
afterEach(() => vi.unstubAllGlobals());

describe('the counter', () => {
  it('asks for the opening cash before the first sale', async () => {
    const view = await renderModulePage(<CounterPage />, { permissions: cashier, api: { ...api, 'GET /pos/counter': { ...counter, shift: null }, 'POST /pos/shifts': shift } });
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/Cash in the drawer now/), '500');
    await user.click(screen.getByRole('button', { name: 'Start your shift' }));
    await waitFor(() => expect(view.sent()[0]).toMatchObject({ path: '/pos/shifts', body: { openingCash: '500.00' } }));
  });

  it('adds what the scanned barcode stands for: a box of 12, or the weight on a scale label', async () => {
    const view = await renderModulePage(<CounterPage />, { permissions: cashier, api: { ...api, 'GET /pos/items': { items: [pen], exact: pen.id, quantity: '12' } } });
    await userEvent.setup().type(await screen.findByLabelText(/barcode|scan|code/i), '8901234567894{Enter}');
    await waitFor(() => expect(view.requests.some((r) => r.path === '/pos/quote' && (r.body as { lines: Array<{ quantity: string }> }).lines[0]?.quantity === '12')).toBe(true));
  });

  it('adds a scanned item twice as two, takes cash, shows the change and starts a new bill', async () => {
    const view = await renderModulePage(<CounterPage />, { permissions: cashier, api: { ...api, 'POST /pos/sales': sale } });
    const user = userEvent.setup();
    const box = await screen.findByLabelText('Scan or search an item');
    await user.type(box, '8901{Enter}');
    expect(await screen.findByRole('textbox', { name: 'Quantity' })).toHaveValue('1');
    await user.type(box, '8901{Enter}');
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Quantity' })).toHaveValue('2'));
    const pay = screen.getByRole('button', { name: 'Take payment' });
    await waitFor(() => expect(pay).toBeEnabled());
    await user.click(pay);
    const panel = within(await screen.findByRole('dialog'));
    const cash = panel.getByLabelText('Cash');
    await user.clear(cash);
    await user.type(cash, '100');
    expect(panel.getByText('Still to pay')).toBeInTheDocument();
    expect(panel.getByRole('button', { name: 'Finish sale' })).toBeDisabled();
    await user.clear(cash);
    await user.type(cash, '200');
    expect(panel.getByText('Change to give')).toBeInTheDocument();
    expect(panel.getByText('₹82.00')).toBeInTheDocument();
    await user.click(panel.getByRole('button', { name: 'Finish sale' }));
    expect(await screen.findByText('Change to give: ₹82.00')).toBeInTheDocument();
    const body = view.sent().find((r) => r.path === '/pos/sales')?.body;
    expect(body).toMatchObject({ customerId: null, total: '118.00', payLater: false, tenders: [{ method: 'cash', amount: '200.00' }], lines: [{ itemId: pen.id, quantity: '2' }] });
    await user.click(screen.getByRole('button', { name: 'New sale' }));
    expect(await screen.findByText('Scan or tap an item to start.')).toBeInTheDocument();
  });

  it('takes a UPI amount off the cash still asked for', async () => {
    await renderModulePage(<CounterPage />, { permissions: cashier, api });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /^Pen/ }));
    const pay = screen.getByRole('button', { name: 'Take payment' });
    await waitFor(() => expect(pay).toBeEnabled());
    await user.click(pay);
    const panel = within(await screen.findByRole('dialog'));
    await user.type(panel.getByLabelText('UPI'), '100');
    expect(panel.getByLabelText('Cash')).toHaveValue('18.00');
  });

  it('says why a price is refused and does not let the bill be paid', async () => {
    await renderModulePage(<CounterPage />, { permissions: cashier, api: { ...api, 'POST /pos/quote': () => refusal(409, 'CONFLICT', 'POS_DISCOUNT_LIMIT', { params: { item: 'Pen', percent: '10' } }) } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /^Pen/ }));
    expect(await screen.findByText(/at most 10% off Pen/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Take payment' })).toBeDisabled();
  });
});

describe('a counter sale', () => {
  const at = { path: `/pos/sales/${id(20)}`, route: '/pos/sales/:id' };
  it('prints a receipt and takes goods back', async () => {
    const view = await renderModulePage(<PosSalePage />, { ...at, permissions: cashier, api: { ...api, [`GET /pos/sales/${id(20)}`]: sale, [`POST /pos/sales/${id(20)}/return`]: { ...sale, kind: 'return' } } });
    const user = userEvent.setup();
    expect(await screen.findByText('Meera Stores')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Take goods back' }));
    const form = within(await screen.findByRole('dialog'));
    await user.type(form.getByLabelText('Pen'), '1');
    await user.type(form.getByLabelText(/^Reason/), 'Broken');
    await user.click(form.getByRole('button', { name: 'Take goods back' }));
    await waitFor(() => expect(view.sent()[0]?.body).toMatchObject({ method: 'cash', reason: 'Broken', reference: null, lines: [{ lineId: id(22), quantity: '1' }] }));
  });
});

describe('a shift', () => {
  const at = { path: `/pos/shifts/${id(1)}`, route: '/pos/shifts/:id' };
  it('hides the expected cash until the drawer is counted', async () => {
    const view = await renderModulePage(<ShiftPage />, { ...at, permissions: cashier, api: { [`GET /pos/shifts/${id(1)}`]: shift, [`POST /pos/shifts/${id(1)}/close`]: shift } });
    const user = userEvent.setup();
    expect(await screen.findByText('Shown after you count the cash')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close shift' }));
    const form = within(await screen.findByRole('dialog'));
    await user.type(form.getByLabelText(/Cash counted/), '640');
    await user.click(form.getByRole('button', { name: 'Close shift' }));
    await waitFor(() => expect(view.sent()[0]?.body).toMatchObject({ countedCash: '640.00', note: null }));
  });

  it('lets only a manager accept a difference', async () => {
    const closed = { ...shift, closedAt: '2026-12-23T12:00:00.000Z', expectedCash: '666.00', countedCash: '650.00', difference: '-16.00' };
    await renderModulePage(<ShiftPage />, { ...at, permissions: cashier, api: { [`GET /pos/shifts/${id(1)}`]: closed } });
    expect(await screen.findByText('-₹16.00')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accept the difference' })).not.toBeInTheDocument();
  });
});
