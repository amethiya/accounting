import type { GstAdvance } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { GstAdvancesPage } from './GstAdvancesPage.js';
import { onePage, renderModulePage } from '../../shared/testing/moduleTestUtils.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const RATE = { id: id(9), name: 'GST 18%', rate: '18', cessRate: '0', status: 'active', isSystem: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
const receipt = { voucherId: id(1), number: 'RCT/1', date: '2026-11-10', partyId: id(2), partyName: 'Asha Clinic', amount: '23600.00', available: '11800.00', stateCode: '27' };
const advance: GstAdvance = {
  id: id(3), status: 'open', receiptVoucherId: id(1), receiptNumber: 'RCT/1', date: '2026-11-10', partyId: id(2), partyName: 'Meera School', placeOfSupply: '27', supplyType: 'INTRA', taxRate: '18',
  gross: '11800.00', taxable: '10000.00', igst: '0.00', cgst: '900.00', sgst: '900.00', cess: '0.00', left: '11800.00', toUse: true, voucherId: id(4), note: null, uses: [], version: 2,
};
const api = {
  'GET /gst/advances': { items: [advance] },
  'GET /gst/advances/receipts': { items: [receipt] },
  'GET /masters/tax-rates': onePage([RATE]),
  [`GET /gst/advances/${id(3)}/invoices`]: { items: [{ id: id(5), number: 'INV/8', date: '2026-12-01', total: '11800.00', room: '11800.00' }] },
};
const ALL = ['gst.view', 'gst.create', 'gst.edit', 'accounting.view', 'accounting.approve', 'accounting.delete', 'masters.view'];
afterEach(() => vi.unstubAllGlobals());

describe('GST on advances', () => {
  it('records the GST on a receipt, starting from the customer’s state', async () => {
    const page = await renderModulePage(<GstAdvancesPage />, { permissions: ALL, api: { ...api, 'POST /gst/advances': advance } });
    const user = userEvent.setup();
    const row = (await screen.findByText('Asha Clinic')).closest('tr')!;
    await user.click(within(row).getByRole('button', { name: 'Record GST' }));
    const form = await screen.findByRole('dialog');
    await user.click(await within(form).findByRole('combobox', { name: /GST rate/ }));
    await user.click(await screen.findByRole('option', { name: 'GST 18%' }));
    await user.click(within(form).getByRole('button', { name: 'Record GST' }));
    await waitFor(() => expect(page.sent().at(-1)?.body).toEqual({ voucherId: id(1), gross: '11800.00', taxRateId: id(9), placeOfSupply: '27', note: null }));
  });

  it('points at an advance whose invoice exists, and uses it', async () => {
    const page = await renderModulePage(<GstAdvancesPage />, { permissions: ALL, api: { ...api, [`POST /gst/advances/${id(3)}/use`]: { ...advance, status: 'used', toUse: false } } });
    const user = userEvent.setup();
    expect(await screen.findByText(/1 advance already has its invoice/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Use on invoice' }));
    const form = await screen.findByRole('dialog');
    await user.click(await within(form).findByRole('combobox', { name: /Invoice/ }));
    await user.click(await screen.findByRole('option', { name: /INV\/8/ }));
    await user.click(within(form).getByRole('button', { name: 'Use on invoice' }));
    await waitFor(() => expect(page.sent().at(-1)?.body).toEqual({ invoiceId: id(5), gross: '11800.00', version: 2 }));
  });

  it('gives a reader the lists and no buttons', async () => {
    await renderModulePage(<GstAdvancesPage />, { permissions: ['gst.view'], api });
    expect(await screen.findByText('Meera School')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Record GST|Use on invoice|Cancel/ })).not.toBeInTheDocument();
  });
});
