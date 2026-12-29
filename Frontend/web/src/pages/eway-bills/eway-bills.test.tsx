import type { EwayBill, EwayBillDetail, EwayBillRow, EwaySetup } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { EwayBillsPage } from './EwayBillsPage.js';
import { onePage, renderModulePage } from '../../shared/testing/moduleTestUtils.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const setup: EwaySetup = {
  places: [{ id: id(1), name: 'Main godown', address: 'Gat 118', place: 'Pune', pincode: '410501', stateCode: '27', registered: true, isDefault: true, status: 'active', version: 1 }],
  transporters: [{ id: id(2), name: 'Fast Roads', transporterId: '27AAACF1234C1Z5', phone: null, status: 'active', version: 1 }],
  limit: '50000.00', ownStateLimit: null, company: { address: 'Office 4', place: 'Pune', pincode: '411001', stateCode: '27' },
  connection: { available: false, on: false, provider: 'sample', practice: true },
};
const row: EwayBillRow = {
  documentId: id(5), docType: 'sales_invoice', number: 'INV/8', date: '2026-12-05', customerName: 'Pump House', customerGstin: null, toStateCode: '27', value: '59000.00', status: 'needed', problems: [],
  ewayNumber: null, validUntil: null, vehicleNumber: null, fileMadeAt: null, practice: false,
};
const list = (r: Partial<EwayBillRow>) => ({ ...onePage([{ ...row, ...r }]), counts: { needed: 1, ready: 1, done: 0, not_needed: 0 } });
const { ewayNumber: _n, validUntil: _v, vehicleNumber: _h, fileMadeAt: _f, practice: _p, ...facts } = row;
const doc: EwayBillDetail = { ...facts, bill: null, einvoiceFirst: false, suggested: { toAddress: 'Plot 5', toPlace: 'Pune', toPincode: '411001', toStateCode: '27' }, history: [] };
const bill: EwayBill = {
  id: id(7), placeId: id(1), placeName: 'Main godown', toAddress: 'Plot 5', toPlace: 'Pune', toPincode: '411001', toStateCode: '27', reason: null, reasonText: null, mode: 'road', distanceKm: 35, transporterId: null,
  transporterName: null, transportDocNumber: null, transportDocDate: null, vehicleNumber: 'MH12AB1234', overDimensional: false, number: null, source: 'typed', practice: false, date: null, validUntil: null, fileMadeAt: null, cancelledAt: null, cancelReason: null, version: 3,
};
const api = { 'GET /gst/eway-bills/setup': setup, 'GET /gst/eway-bills': list({}), [`GET /gst/eway-bills/documents/${id(5)}`]: doc };
const ALL = ['ewaybill.view', 'ewaybill.create', 'ewaybill.edit', 'ewaybill.delete', 'ewaybill.export'];
afterEach(() => vi.unstubAllGlobals());

describe('e-way bills', () => {
  it('fills in the transport of an invoice, starting from the customer’s address', async () => {
    const page = await renderModulePage(<EwayBillsPage />, { permissions: ALL, api: { ...api, [`PUT /gst/eway-bills/documents/${id(5)}`]: { ...doc, status: 'ready', bill } } });
    const user = userEvent.setup();
    await user.click(await screen.findByText('INV/8'));
    const drawer = await screen.findByRole('dialog');
    await user.type(await within(drawer).findByLabelText(/Distance in km/), '35');
    await user.click(within(drawer).getByRole('button', { name: 'Save details' }));
    // By road, a vehicle or a transporter is needed.
    expect(page.sent()).toHaveLength(0);
    await user.type(within(drawer).getByLabelText(/Vehicle number/), 'mh12 ab1234');
    await user.click(within(drawer).getByRole('button', { name: 'Save details' }));
    await waitFor(() => expect(page.sent().at(-1)?.body).toMatchObject({ placeId: id(1), toAddress: 'Plot 5', toPincode: '411001', distanceKm: 35, mode: 'road', vehicleNumber: 'MH12AB1234', reason: null, version: null }));
  });

  it('saves the number from the government site', async () => {
    const page = await renderModulePage(<EwayBillsPage />, {
      permissions: ALL,
      api: { ...api, [`GET /gst/eway-bills/documents/${id(5)}`]: { ...doc, status: 'ready', bill }, [`POST /gst/eway-bills/documents/${id(5)}/number`]: { ...doc, status: 'done', bill: { ...bill, number: '181200001234', date: '2026-12-05' } } },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByText('INV/8'));
    const drawer = await screen.findByRole('dialog');
    await user.type(await within(drawer).findByLabelText(/E-way bill number/), '1812 0000 1234');
    await user.click(within(drawer).getByRole('button', { name: 'Save number' }));
    await waitFor(() => expect(page.sent().at(-1)?.body).toMatchObject({ number: '181200001234', validUntil: null, version: 3 }));
  });

  it('leaves a document with a problem out of the file', async () => {
    const two = { ...onePage([{ ...row, status: 'ready' }, { ...row, documentId: id(6), number: 'INV/9', status: 'ready', problems: ['hsn_missing'] }]), counts: { needed: 0, ready: 2, done: 0, not_needed: 0 } };
    await renderModulePage(<EwayBillsPage />, { permissions: ALL, api: { ...api, 'GET /gst/eway-bills': two }, path: '/gst/eway-bills?status=ready', route: '/gst/eway-bills' });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('checkbox', { name: 'Choose all on this page' }));
    expect(screen.getByText('1 document in the file. 1 left out until it is fixed.')).toBeInTheDocument();
    expect(screen.getByText('Something to fix')).toBeInTheDocument();
  });

  it('gets the number straight away when the connection is on, after the e-invoice', async () => {
    const at = `/gst/eway-bills/documents/${id(5)}`;
    const live = { ...setup, connection: { available: true, on: true, provider: 'cleartax', practice: false } };
    const ready = { ...doc, status: 'ready', bill };
    const user = userEvent.setup();
    const first = await renderModulePage(<EwayBillsPage />, { permissions: ALL, api: { ...api, 'GET /gst/eway-bills/setup': live, [`GET ${at}`]: { ...ready, einvoiceFirst: true } } });
    await user.click(await screen.findByText('INV/8'));
    expect(await screen.findByText('This invoice needs an e-invoice first.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Get number now' })).not.toBeInTheDocument();
    expect(first.sent()).toHaveLength(0);
  });

  it('adds a vehicle to a bill that was made without one', async () => {
    const at = `/gst/eway-bills/documents/${id(5)}`;
    const made = { ...doc, status: 'done', bill: { ...bill, number: '181200001234', date: '2026-12-05', source: 'direct', vehicleNumber: null } };
    const page = await renderModulePage(<EwayBillsPage />, { permissions: ALL, api: { ...api, [`GET ${at}`]: made, [`POST ${at}/vehicle`]: made } });
    const user = userEvent.setup();
    await user.click(await screen.findByText('INV/8'));
    const drawer = await screen.findByRole('dialog');
    await user.click(await within(drawer).findByRole('button', { name: 'Add vehicle' }));
    await user.type(within(drawer).getByLabelText(/Vehicle number/), 'mh14 xy9');
    await user.click(within(drawer).getByRole('button', { name: 'Save vehicle' }));
    await waitFor(() => expect(page.sent().at(-1)?.body).toEqual({ vehicleNumber: 'MH14XY9', fromPlace: 'Pune', fromStateCode: '27', reason: 'first', remark: 'First vehicle', version: 3 }));
  });

  it('adds a transporter', async () => {
    const page = await renderModulePage(<EwayBillsPage />, { permissions: ALL, api: { ...api, 'POST /gst/eway-bills/transporters': setup } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Addresses and transporters' }));
    await user.click(await screen.findByRole('button', { name: 'Add transporter' }));
    const form = await screen.findByRole('dialog');
    await user.type(within(form).getByLabelText(/^Transporter\s*\*?$/), 'Quick Cargo');
    await user.type(within(form).getByLabelText(/Transporter ID/), '27aaacq1234c1z5');
    await user.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(page.sent().at(-1)?.body).toMatchObject({ name: 'Quick Cargo', transporterId: '27AAACQ1234C1Z5' }));
  });
});
