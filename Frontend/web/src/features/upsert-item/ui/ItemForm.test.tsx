import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ItemForm } from './ItemForm.js';
import { featuresOn } from '../../../shared/testing/featureSwitches.js';
import { onePage, renderModulePage, testItem } from '../../../shared/testing/moduleTestUtils.js';

const id = '00000000-0000-4000-8000-000000000010';
const phone = testItem(id, 'Phone', { hsnCode: '8517', saleRate: '100.0000', purchaseRate: '80.0000', openingStock: '0.0000', openingStockRate: '0.0000', reorderLevel: '0.0000' });
const nothing = () => undefined;
const show = (on: boolean) =>
  renderModulePage(<ItemForm mode="edit" item={phone} onSaved={nothing} onCancel={nothing} />, {
    permissions: ['masters.view', 'masters.edit', 'company.view'],
    api: { 'GET /settings/document-defaults': on ? featuresOn('stock_batches') : featuresOn(), 'GET /masters/tax-rates': onePage([]), [`PATCH /masters/items/${id}`]: phone },
  });
afterEach(() => vi.unstubAllGlobals());

describe('how an item is tracked', () => {
  it('is asked only when the company uses batches', async () => {
    const view = await show(false);
    await waitFor(() => expect(view.requests.some((r) => r.path === '/settings/document-defaults')).toBe(true));
    expect(screen.queryByRole('combobox', { name: 'Keep track by' })).not.toBeInTheDocument();
  });

  it('is saved with the item, expiry date included', async () => {
    const view = await show(true);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('combobox', { name: 'Keep track by' }));
    await user.click(await screen.findByRole('option', { name: 'Serial number' }));
    await user.click(await screen.findByRole('checkbox', { name: /Has an expiry date/ }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(view.sent()[0]?.body).toEqual({ tracking: 'serial', tracksExpiry: true }));
  });
});

describe('the code of a service', () => {
  it('is its SAC: asked under that name, refused when it is an HSN, and sent', async () => {
    const view = await show(false);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('radio', { name: 'Service' }));
    const sac = screen.getByRole('textbox', { name: /SAC code/ });
    expect(sac).toHaveValue('');
    await user.type(sac, '8517');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findAllByText(/A service needs a SAC code/))[0]).toBeVisible();
    await user.clear(sac);
    await user.type(sac, '998311');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(view.sent()[0]?.body).toEqual({ itemType: 'service', hsnCode: '998311' }));
  });
});
