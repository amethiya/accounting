import type { FxDocumentDetail, FxOutstanding, FxRateView } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FxDocumentFormPage } from './FxDocumentFormPage.js';
import { FxDocumentPage } from './FxDocumentPage.js';
import { FxGainsPage } from './FxGainsPage.js';
import { FxOutstandingPage } from './FxOutstandingPage.js';
import { FxRatesPage } from './FxRatesPage.js';
import { onePage, refusal, renderModulePage, testItem, testParty } from '../../shared/testing/moduleTestUtils.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const doc: FxDocumentDetail = {
  id: id(1), kind: 'invoice', documentId: id(2), number: 'INV/7', date: '2026-04-10', dueDate: null, party: { id: id(3), name: 'Hudson Imports' }, currency: 'USD', rate: '83', foreignTotal: '1000.00', inrTotal: '83000.00',
  foreignOpen: '600.00', inrOpen: '49800.00', state: 'part', version: 1, treatment: 'lut', lutNumber: 'AD27', supplierBillNumber: null, country: 'United States', portCode: null, shippingBillNumber: null, shippingBillDate: null,
  foreignTax: '0.00', partyAddress: '5th Avenue', company: { name: 'Meera Rugs', gstin: '27AAPFU0939F1ZV' },
  lines: [{ id: id(4), item: 'Rug', hsnCode: '5702', description: null, quantity: '10', unit: 'NOS', rate: '100', discountPercent: null, amount: '1000.00' }],
  settlements: [{ id: id(5), date: '2026-05-05', foreignAmount: '400.00', rate: '85', inrAmount: '34000.00', bankCharges: '500.00', gain: '800.00', account: 'City Bank', reference: null, voucherId: id(6), undone: false }],
};
const all = ['multicurrency.view', 'multicurrency.create', 'multicurrency.edit', 'multicurrency.delete', 'multicurrency.approve', 'multicurrency.export', 'banking.view', 'accounting.view'];
const noRate = { 'GET /multicurrency/rates/on': { rate: null, onDate: null } };
afterEach(() => vi.unstubAllGlobals());

describe('a new export invoice', () => {
  const page = { path: '/multicurrency/documents/new/invoice', route: '/multicurrency/documents/new/:kind' };
  const lists = { 'GET /masters/parties': onePage([testParty(id(3), 'Hudson Imports')]), 'GET /masters/items': onePage([testItem(id(7), 'Rug')]) };

  it('uses the saved rate, adds up in both currencies and sends the lines', async () => {
    const view = await renderModulePage(<FxDocumentFormPage />, { ...page, permissions: all, api: { ...lists, 'GET /multicurrency/rates/on': { rate: '82.5', onDate: '2026-04-01' }, 'POST /multicurrency/documents': doc } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Use the saved rate 82.5/ }));
    expect(screen.getByLabelText(/Rupees for one unit/)).toHaveValue('82.5');
    await user.click(screen.getByRole('combobox', { name: /Customer abroad/ }));
    await user.click(await screen.findByRole('option', { name: /Hudson Imports/ }));
    await user.click(screen.getByRole('combobox', { name: /Item/ }));
    await user.click(await screen.findByRole('option', { name: /Rug/ }));
    const price = screen.getByRole('textbox', { name: /Price/ });
    await user.clear(price);
    await user.type(price, '100');
    expect(screen.getByText('USD 100.00')).toBeInTheDocument();
    expect(screen.getByText('₹8,250.00')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save and post' }));
    await waitFor(() => expect(view.sent()).toHaveLength(1));
    expect(view.sent()[0]?.body).toMatchObject({ kind: 'invoice', currency: 'USD', rate: '82.5', treatment: 'lut', supplierBillNumber: null, lines: [{ quantity: '1', discountPercent: null }] });
  });

  it('asks for what is missing before anything is sent', async () => {
    const view = await renderModulePage(<FxDocumentFormPage />, { ...page, permissions: all, api: { ...lists, ...noRate } });
    expect(await screen.findByText('No rate is saved for this currency yet.')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Save and post' }));
    expect((await screen.findAllByText(/required/i)).length).toBeGreaterThan(0);
    expect(view.sent()).toHaveLength(0);
  });
});

describe('one invoice', () => {
  const page = { path: `/multicurrency/documents/${doc.id}`, route: '/multicurrency/documents/:id' };
  const api = { [`GET /multicurrency/documents/${doc.id}`]: doc, ...noRate, 'GET /banking/accounts': [] };

  it('shows both currencies, the gain on a payment and the words an export needs', async () => {
    await renderModulePage(<FxDocumentPage />, { ...page, permissions: all, api });
    expect(await screen.findByText('USD 600.00')).toBeInTheDocument();
    expect(screen.getByText('+₹800.00')).toBeInTheDocument();
    expect(screen.getByText(/under letter of undertaking AD27 without payment/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });

  it('offers a viewer nothing to change', async () => {
    await renderModulePage(<FxDocumentPage />, { ...page, permissions: ['multicurrency.view'], api });
    await screen.findByText('USD 600.00');
    for (const name of ['Record money received', 'Shipping papers', 'Undo payment']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
  });

  it('saves shipping papers and undoes a payment with a reason', async () => {
    const view = await renderModulePage(<FxDocumentPage />, { ...page, permissions: all, api: { ...api, [`PUT /multicurrency/documents/${doc.id}/shipping`]: doc, [`POST /multicurrency/documents/${doc.id}/settlements/${id(5)}/undo`]: doc } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Shipping papers' }));
    const drawer = within(await screen.findByRole('dialog'));
    await user.type(drawer.getByLabelText('Port code'), 'INNSA1');
    await user.click(drawer.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(view.sent()[0]?.body).toMatchObject({ portCode: 'INNSA1', country: 'United States', version: 1 }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Undo payment' }));
    const ask = within(await screen.findByRole('dialog'));
    await user.type(ask.getByRole('textbox'), 'Wrong rate');
    await user.click(ask.getByRole('button', { name: 'Undo payment' }));
    await waitFor(() => expect(view.sent()[1]?.body).toEqual({ reason: 'Wrong rate' }));
  });
});

describe('unpaid amounts and rates', () => {
  const rows: FxOutstanding = {
    asOf: '2026-05-31', missingRates: [], totals: [{ kind: 'invoice', currency: 'USD', foreignOpen: '600.00', inrOpen: '49800.00', inrNow: '50400.00' }],
    rows: [{ id: doc.id, kind: 'invoice', number: 'INV/7', date: '2026-04-10', dueDate: null, party: doc.party, currency: 'USD', bookedRate: '83', foreignOpen: '600.00', inrOpen: '49800.00', rate: '84', inrNow: '50400.00', gain: '600.00' }],
  };

  it('writes the period-end value only after asking, and shows a refusal', async () => {
    const view = await renderModulePage(<FxOutstandingPage />, { permissions: all, api: { 'GET /multicurrency/outstanding': rows, 'GET /multicurrency/revaluations': { data: [] }, 'POST /multicurrency/revaluations': refusal(409, 'CONFLICT', 'FX_NOTHING_TO_REVALUE') } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Write the value on/ }));
    const ask = within(await screen.findByRole('alertdialog'));
    await user.click(ask.getByRole('button', { name: /Write the value on/ }));
    expect(await ask.findByText('There is no difference to write on this date.')).toBeInTheDocument();
    expect(view.sent()).toHaveLength(1);
  });

  it('says which rate is missing instead of guessing a value', async () => {
    await renderModulePage(<FxOutstandingPage />, { permissions: all, api: { 'GET /multicurrency/outstanding': { ...rows, missingRates: ['USD'], rows: [{ ...rows.rows[0], rate: null, inrNow: null, gain: null }] }, 'GET /multicurrency/revaluations': { data: [] } } });
    expect(await screen.findByText(/No rate is saved for USD/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Write the value on/ })).not.toBeInTheDocument();
  });

  it('adds a rate, and removes only one that is not in use', async () => {
    const rate = (n: number, used: boolean): FxRateView => ({ id: id(n), currency: 'USD', onDate: '2026-04-01', rate: '82.5', used });
    const view = await renderModulePage(<FxRatesPage />, { permissions: all, api: { 'GET /multicurrency/rates': onePage([rate(8, true), rate(9, false)]), 'GET /multicurrency/luts': { data: [] }, 'PUT /multicurrency/rates': rate(9, false) } });
    const user = userEvent.setup();
    expect(await screen.findAllByRole('button', { name: 'Remove' })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Add a rate' }));
    const drawer = within(await screen.findByRole('dialog'));
    await user.type(drawer.getByLabelText(/Rupees for one unit/), '83.123456');
    await user.click(drawer.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(view.sent()[0]?.body).toMatchObject({ currency: 'USD', rate: '83.123456' }));
  });

  it('shows a loss with its sign', async () => {
    await renderModulePage(<FxGainsPage />, { permissions: all, api: { 'GET /multicurrency/gains': { net: '-400.00', byCurrency: [{ currency: 'EUR', received: '0.00', paid: '200.00', gain: '0.00', loss: '400.00', net: '-400.00' }], rows: [] } } });
    expect(await screen.findByText('EUR 200.00')).toBeInTheDocument();
    expect(screen.getAllByText(/[-−]₹400\.00|₹[-−]400\.00/).length).toBeGreaterThan(0);
  });
});
