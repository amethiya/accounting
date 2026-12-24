import type { LotDetail, LotView } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BatchesPage } from './BatchesPage.js';
import { BatchPage } from './BatchPage.js';
import { InventoryLayout } from './InventoryLayout.js';
import { featuresOn } from '../../shared/testing/featureSwitches.js';
import { onePage, refusal, renderModulePage } from '../../shared/testing/moduleTestUtils.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const item = { id: id(10), name: 'Paracetamol', code: null, unit: 'STRIP', tracking: 'batch' as const };
const lot = (n: number, over: Partial<LotView>): LotView => ({ id: id(n), code: `B-${n}`, item, madeOn: null, expiryOn: '2027-06-30', daysLeft: 200, status: 'ok', quantity: '10', ...over });
const detail: LotDetail = {
  ...lot(1, {}), version: 2, note: null, godowns: [{ godown: { id: id(5), name: 'Main' }, quantity: '10' }],
  history: [
    { date: '2026-12-20', direction: 'out', quantity: '2', godown: { id: id(5), name: 'Main' }, kind: 'sale_out', source: { type: 'sales_invoice', id: id(30), number: 'INV/7', party: 'City Clinic' }, undone: false },
    { date: '2026-12-01', direction: 'in', quantity: '12', godown: { id: id(5), name: 'Main' }, kind: 'purchase_in', source: { type: 'purchase_bill', id: id(31), number: 'BILL/3', party: 'Medico Supplies' }, undone: false },
  ],
};
const api = {
  'GET /settings/document-defaults': featuresOn('stock_batches'),
  'GET /inventory/lots/summary': { inStock: 7, expiring: 2, expired: 1, withoutLot: 1 },
  'GET /inventory/lots': onePage([lot(1, {}), lot(2, { status: 'expiring', daysLeft: 12, expiryOn: '2027-01-04' })]),
};
const all = ['inventory.view', 'inventory.edit', 'company.view'];
afterEach(() => vi.unstubAllGlobals());

describe('the Batches page', () => {
  it('counts what is in stock and what is about to expire, and filters on the server', async () => {
    const view = await renderModulePage(<BatchesPage />, { permissions: all, api });
    expect(await screen.findByText('12 days left')).toBeInTheDocument();
    expect(screen.getByText('Expiring in 90 days')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('radio', { name: 'Expired' }));
    await waitFor(() => expect(view.requests.some((r) => r.path === '/inventory/lots' && r.query.get('show') === 'expired')).toBe(true));
  });

  it('gives a batch to stock held from before', async () => {
    const view = await renderModulePage(<BatchesPage />, {
      permissions: all, path: '/?show=without', route: '/',
      api: {
        ...api,
        'GET /inventory/lots/without': { rows: [{ item, godown: { id: id(5), name: 'Main' }, quantity: '8' }] },
        'GET /inventory/lots/choices': { tracking: 'batch', tracksExpiry: false, lots: [], withoutLot: '8' },
        'POST /inventory/lots/assign': { tracking: 'batch', tracksExpiry: false, lots: [], withoutLot: '0' },
      },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Add batches' }));
    const box = within(await screen.findByRole('dialog'));
    await user.type(await box.findByLabelText('Batch number 1'), 'OLD-1');
    await user.click(box.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(view.sent()[0]).toMatchObject({ path: '/inventory/lots/assign', body: { itemId: item.id, godownId: id(5), direction: 'in', lots: [{ code: 'OLD-1', quantity: '8' }] } }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('a link to Batches while batches are switched off', () => {
  it('leads to the stock list instead of an error', async () => {
    await renderModulePage(<InventoryLayout />, {
      permissions: all, path: '/inventory/batches',
      api: { 'GET /settings/document-defaults': featuresOn('inventory'), 'GET /inventory/summary': { inventoryEnabled: true, multiGodown: false } },
    });
    expect(await screen.findByTestId('elsewhere')).toBeInTheDocument();
  });

  it('stays open while they are on', async () => {
    await renderModulePage(<InventoryLayout />, {
      permissions: all, path: '/inventory/batches',
      api: { 'GET /settings/document-defaults': featuresOn('inventory', 'stock_batches'), 'GET /inventory/summary': { inventoryEnabled: true, multiGodown: false } },
    });
    expect(await screen.findByRole('link', { name: 'Batches' })).toBeInTheDocument();
    expect(screen.queryByTestId('elsewhere')).not.toBeInTheDocument();
  });
});

describe('one batch', () => {
  const at = { path: `/inventory/batches/${id(1)}`, route: '/inventory/batches/:id' };

  it('shows who supplied it and who received it, each with a link', async () => {
    await renderModulePage(<BatchPage />, { ...at, permissions: all, api: { ...api, [`GET /inventory/lots/${id(1)}`]: detail } });
    expect(await screen.findByText('City Clinic')).toBeInTheDocument();
    expect(screen.getByText('Medico Supplies')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'INV/7' })).toHaveAttribute('href', `/sales/invoices/${id(30)}`);
  });

  it('corrects the number, and says why when it is refused', async () => {
    const view = await renderModulePage(<BatchPage />, {
      ...at, permissions: all,
      api: { ...api, [`GET /inventory/lots/${id(1)}`]: detail, [`PATCH /inventory/lots/${id(1)}`]: () => refusal(409, 'CONFLICT', 'INVENTORY_LOT_CODE_TAKEN', { params: { lot: 'B-2' } }) },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Correct details' }));
    const box = within(await screen.findByRole('dialog'));
    await user.clear(box.getByLabelText(/Batch number/));
    await user.type(box.getByLabelText(/Batch number/), 'B-2');
    await user.click(box.getByRole('button', { name: 'Save' }));
    expect(await box.findByText('This item already has a batch or serial number "B-2".')).toBeInTheDocument();
    expect(view.sent()[0]?.body).toEqual({ code: 'B-2', expiryOn: '2027-06-30', madeOn: null, note: null, version: 2 });
  });

  it('hides the change button from someone who may only look', async () => {
    await renderModulePage(<BatchPage />, { ...at, permissions: ['inventory.view', 'company.view'], api: { ...api, [`GET /inventory/lots/${id(1)}`]: detail } });
    await screen.findByText('City Clinic');
    expect(screen.queryByRole('button', { name: 'Correct details' })).not.toBeInTheDocument();
  });
});
