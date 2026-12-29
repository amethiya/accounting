import type { EinvoiceDetail, EinvoiceRow, EinvoiceSetup } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { EinvoicesPage } from './EinvoicesPage.js';
import { onePage, refusal, renderModulePage } from '../../shared/testing/moduleTestUtils.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const setup: EinvoiceSetup = {
  on: true, fromDate: '2026-12-01', timeLimit: false, aboveLimit: true, registered: true, addressComplete: true,
  rules: { turnoverLimit: '50000000.00', lateDays: 30, lateTurnover: '100000000.00', cancelHours: 24 }, connection: { available: true, on: false, provider: 'cleartax', practice: false },
};
const live = { ...setup, connection: { ...setup.connection, on: true } };
const row: EinvoiceRow = {
  documentId: id(5), docType: 'sales_invoice', number: 'INV/8', date: '2026-12-05', customerName: 'Pump House', customerGstin: '27AAACR5055K1Z7', value: '59000.00', status: 'needed', problems: [],
  irn: null, ackNumber: null, ackAt: null, hasQr: false, practice: false, fileMadeAt: null,
};
const page = (...rows: Partial<EinvoiceRow>[]) => ({ ...onePage(rows.map((r) => ({ ...row, ...r }))), counts: { needed: rows.length, done: 0, cancelled: 0, not_needed: 0 } });
const doc: EinvoiceDetail = {
  ...row, isExport: false, shipsElsewhere: false, source: null, cancelBefore: null, cancelledAt: null, cancelReason: null, version: null,
  details: { supply: 'regular', buyerAddress: 'Plot 5', buyerPlace: 'Pune', buyerPincode: '411001', shipPlace: null, shipPincode: null, countryCode: null, portCode: null, shippingBillNumber: null, shippingBillDate: null },
};
const IRN = 'a'.repeat(64);
const done: EinvoiceDetail = { ...doc, status: 'done', irn: IRN, ackNumber: '112010036563310', ackAt: '2026-12-05T08:00:00.000Z', hasQr: true, source: 'direct', cancelBefore: '2099-12-06T08:00:00.000Z', version: 2 };
const at = `/gst/einvoices/documents/${id(5)}`;
const api = { 'GET /gst/einvoices/setup': setup, 'GET /gst/einvoices': page({}), [`GET ${at}`]: doc };
const ALL = ['einvoice.view', 'einvoice.create', 'einvoice.edit', 'einvoice.delete', 'einvoice.export', 'ewaybill.view'];
afterEach(() => vi.unstubAllGlobals());

describe('e-invoices', () => {
  it('sends the chosen ones one by one, and says which were refused and why', async () => {
    const other = `/gst/einvoices/documents/${id(6)}`;
    const p = await renderModulePage(<EinvoicesPage />, {
      permissions: ALL,
      api: {
        ...api,
        'GET /gst/einvoices/setup': live,
        'GET /gst/einvoices': page({}, { documentId: id(6), number: 'INV/9' }, { documentId: id(7), number: 'INV/10', problems: ['hsn'] }),
        [`POST ${at}/generate`]: () => refusal(409, 'CONFLICT', 'GST_CONNECT_REFUSED', { params: { message: 'GSTIN is cancelled' } }),
        [`POST ${other}/generate`]: done,
      },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('checkbox', { name: 'Choose all on this page' }));
    expect(screen.getByText('2 documents ready. 1 left out until it is fixed.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Get numbers now' }));
    expect(await screen.findByText('1 number saved')).toBeInTheDocument();
    expect(screen.getByText(/INV\/8: .*GSTIN is cancelled/)).toBeInTheDocument();
    expect(p.sent()).toHaveLength(2);
  });

  it('without the connection offers the file and takes the number by hand', async () => {
    const p = await renderModulePage(<EinvoicesPage />, { permissions: ALL, api: { ...api, [`POST ${at}/number`]: done } });
    const user = userEvent.setup();
    await user.click(await screen.findByText('INV/8'));
    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByRole('button', { name: 'Download file' })).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Get number now' })).not.toBeInTheDocument();
    await user.type(within(drawer).getByLabelText(/IRN/), 'abc');
    await user.type(within(drawer).getByLabelText(/Acknowledgement number/), '112010036563310');
    await user.click(within(drawer).getByRole('button', { name: 'Save number' }));
    expect(p.sent()).toHaveLength(0);
    await user.clear(within(drawer).getByLabelText(/IRN/));
    await user.type(within(drawer).getByLabelText(/IRN/), IRN.toUpperCase());
    await user.click(within(drawer).getByRole('button', { name: 'Save number' }));
    await waitFor(() => expect(p.sent().at(-1)?.body).toMatchObject({ irn: IRN, ackNumber: '112010036563310', signedQr: null, version: null }));
  });

  it('cancels with one of the government\'s reasons', async () => {
    const p = await renderModulePage(<EinvoicesPage />, { permissions: ALL, api: { ...api, 'GET /gst/einvoices/setup': live, [`GET ${at}`]: done, [`POST ${at}/cancel`]: { ...done, status: 'cancelled' } } });
    const user = userEvent.setup();
    await user.click(await screen.findByText('INV/8'));
    await user.click(await screen.findByRole('button', { name: 'Cancel e-invoice' }));
    const ask = await screen.findByRole('dialog', { name: 'Cancel this e-invoice?' });
    await user.type(within(ask).getByLabelText('In a few words'), 'Wrong rate');
    await user.click(within(ask).getByRole('button', { name: 'Cancel e-invoice' }));
    await waitFor(() => expect(p.sent().at(-1)?.body).toEqual({ reasonCode: 'mistake', reason: 'Wrong rate', version: 2 }));
  });

  it('never shows a practice number as a real one', async () => {
    const practice = { ...live, connection: { ...live.connection, provider: 'sample', practice: true } };
    await renderModulePage(<EinvoicesPage />, { permissions: ALL, api: { ...api, 'GET /gst/einvoices/setup': practice, [`GET ${at}`]: { ...done, irn: 'PRACTICE-1', practice: true } } });
    const user = userEvent.setup();
    expect(await screen.findByText(/Practice mode: nothing is sent to the government/)).toBeInTheDocument();
    await user.click(await screen.findByText('INV/8'));
    expect(await screen.findByText(/This is a practice number, not a government one/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove practice number' })).toBeInTheDocument();
  });

  it('is switched on under Set up', async () => {
    const off = { ...setup, on: false, fromDate: null };
    const p = await renderModulePage(<EinvoicesPage />, { permissions: ALL, api: { ...api, 'GET /gst/einvoices/setup': off, 'PUT /gst/einvoices/settings': setup, 'PUT /gst/connection': live.connection } });
    const user = userEvent.setup();
    expect(await screen.findByText('E-invoices are switched off for this company')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Set up' }));
    await user.click(await screen.findByRole('checkbox', { name: /Yes, we make e-invoices/ }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(p.sent().at(-1)?.body).toMatchObject({ on: true, timeLimit: false }));
    await user.click(screen.getByRole('button', { name: 'Switch on' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Switch on' }));
    await waitFor(() => expect(p.sent().at(-1)).toMatchObject({ path: '/gst/connection', body: { on: true } }));
  });
});
