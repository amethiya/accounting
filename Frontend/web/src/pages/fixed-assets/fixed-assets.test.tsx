import type { AssetCategoryView, AssetView, DepreciationPreview } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AssetsPage } from './AssetsPage.js';
import { DepreciationPage } from './DepreciationPage.js';
import { residualOf } from './residual.js';
import { refusal, renderModulePage } from '../../shared/testing/moduleTestUtils.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const category: AssetCategoryView = { id: id(1), name: 'Vehicles', method: 'slm', lifeYears: '8', residualPercent: '5', wdvRate: null, taxRate: '15', assetLedger: { id: id(2), name: 'Vehicles' }, assetCount: 1, version: 1 };
const van: AssetView = {
  id: id(3), code: 'FA-00001', name: 'Delivery van', category: { id: id(1), name: 'Vehicles' }, status: 'active', purchaseDate: '2025-04-01', putToUseDate: '2025-04-01',
  cost: '100000.00', accumulated: '18989.59', bookValue: '81010.41', depreciatedUpTo: '2026-03-31', version: 1,
};
const listApi = {
  'GET /fixed-assets/summary': { activeCount: 1, cost: '100000.00', accumulated: '18989.59', bookValue: '81010.41', lastRunTo: '2026-03-31' },
  'GET /fixed-assets/categories': { data: [category] },
  'GET /fixed-assets/assets': { data: [van], page: 1, pageSize: 25, total: 1, totalPages: 1 },
};
const preview: DepreciationPreview = {
  to: '2026-03-31', total: '18989.59',
  rows: [{ id: id(3), code: 'FA-00001', name: 'Delivery van', categoryName: 'Vehicles', fromDate: '2025-04-01', toDate: '2026-03-31', bookValueBefore: '100000.00', amount: '18989.59', bookValueAfter: '81010.41' }],
};
afterEach(() => vi.unstubAllGlobals());

describe('residualOf', () => {
  it('works out a percentage to the paisa', () => {
    expect(residualOf('100000', '5')).toBe('5000.00');
    expect(residualOf('333.33', '5')).toBe('16.67');
    expect(residualOf('', '5')).toBe('');
  });
});

describe('asset register', () => {
  it('lists assets with their value now', async () => {
    await renderModulePage(<AssetsPage />, { permissions: ['fixedassets.view'], api: listApi });
    const row = (await screen.findByText('Delivery van')).closest('tr')!;
    expect(within(row).getByText(/81,010\.41/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /new asset|add asset/i })).not.toBeInTheDocument();
  });

  it('fills life and end value from the category and sends the new asset', async () => {
    const page = await renderModulePage(<AssetsPage />, {
      permissions: ['fixedassets.view', 'fixedassets.create'],
      api: { ...listApi, 'POST /fixed-assets/assets': refusal(403, 'FORBIDDEN', 'MODULE_FEATURE_DISABLED') },
    });
    const user = userEvent.setup();
    await screen.findByText('Delivery van');
    await user.click(screen.getByRole('button', { name: /asset/i }));
    const form = within(await screen.findByRole('dialog'));
    await user.type(form.getByLabelText(/^Name/), 'Forklift');
    await user.type(form.getByLabelText(/^Cost/), '200000');
    await user.click(form.getByRole('combobox', { name: /^Category/ }));
    await user.click(await screen.findByRole('option', { name: 'Vehicles' }));
    expect(form.getByLabelText(/^Useful life/)).toHaveValue('8');
    await user.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(page.sent()).toHaveLength(1));
    expect(page.sent()[0]).toMatchObject({ path: '/fixed-assets/assets', body: { name: 'Forklift', cost: '200000.00', residualValue: '10000.00', lifeYears: '8', categoryId: id(1), supplierId: null } });
    // The refusal keeps the form open with its reason.
    expect(await form.findByRole('alert')).toBeInTheDocument();
  });
});

describe('depreciation', () => {
  const api = { 'GET /fixed-assets/depreciation/preview': preview, 'GET /fixed-assets/depreciation/runs': { data: [] } };

  it('posts what the preview shows, after a confirmation', async () => {
    const run = { id: id(9), toDate: '2026-03-31', status: 'posted', total: '18989.59', assetCount: 1, voucherId: id(8), canUndo: true, version: 1, createdAt: '2026-04-01T00:00:00.000Z' };
    const page = await renderModulePage(<DepreciationPage />, { permissions: ['fixedassets.view', 'fixedassets.approve'], api: { ...api, 'POST /fixed-assets/depreciation/runs': run } });
    const user = userEvent.setup();
    await screen.findByText('Delivery van');
    await user.click(screen.getByRole('button', { name: /post/i }));
    expect(page.sent()).toHaveLength(0);
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: /post/i }));
    await waitFor(() => expect(page.sent()).toHaveLength(1));
    expect(page.sent()[0]!.path).toBe('/fixed-assets/depreciation/runs');
  });

  it('offers no posting to someone who may only look', async () => {
    await renderModulePage(<DepreciationPage />, { permissions: ['fixedassets.view'], api });
    await screen.findByText('Delivery van');
    expect(screen.queryByRole('button', { name: /post/i })).not.toBeInTheDocument();
  });
});
