import type { CustomerStanding, PriceHistoryRow } from '@books/shared';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { CustomerStandingNote, LastPrice, QuantityTotals } from './index.js';
import { renderModulePage } from '../../shared/testing/moduleTestUtils.js';

const ID = '00000000-0000-4000-8000-00000000000';
const row = (over: Partial<PriceHistoryRow> = {}): PriceHistoryRow => ({ documentId: `${ID}1`, number: 'INV/1', date: '2026-06-01', partyId: `${ID}2`, partyName: 'Asha', quantity: '5.0000', unit: 'NOS', unitFactor: '1', rate: '120.5000', discountKind: null, discountValue: null, pricesIncludeTax: false, ...over });
const other = row({ documentId: `${ID}3`, number: 'INV/2', partyId: `${ID}4`, partyName: 'Other', rate: '150.0000' });
const props = { side: 'sales' as const, item: { id: `${ID}5`, name: 'Chair' }, party: { id: `${ID}2`, name: 'Asha' }, pricesIncludeTax: false };
const api = { 'GET /sales/price-history': { last: row(), rows: [other, row()] } };
const permissions = ['sales.view'];

describe('the last price under a line', () => {
  it('shows it, and puts an older one on the line when asked', async () => {
    const onRate = vi.fn();
    await renderModulePage(<LastPrice {...props} fill={false} onRate={onRate} />, { permissions, api });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Last: .*120\.50/ }));
    expect(onRate).not.toHaveBeenCalled();
    const dialog = within(await screen.findByRole('dialog'));
    await user.click(dialog.getByRole('button', { name: /150\.00 from INV\/2/ }));
    expect(onRate).toHaveBeenCalledWith('150.00');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('fills the rate once when the company asks for it, but not a rate typed the other way round for tax', async () => {
    const onRate = vi.fn();
    await renderModulePage(<LastPrice {...props} fill onRate={onRate} />, { permissions, api });
    await waitFor(() => expect(onRate).toHaveBeenCalledWith('120.50'));
    expect(onRate).toHaveBeenCalledTimes(1);
    cleanup();
    const never = vi.fn();
    await renderModulePage(<LastPrice {...props} pricesIncludeTax fill onRate={never} />, { permissions, api });
    await screen.findByRole('button', { name: /Last/ });
    expect(never).not.toHaveBeenCalled();
  });
});

it('works out an older price for a box when the line is in boxes', async () => {
  const onRate = vi.fn();
  await renderModulePage(<LastPrice {...props} unitFactor="12" fill onRate={onRate} />, { permissions, api });
  await waitFor(() => expect(onRate).toHaveBeenCalledWith('1446'));
  expect(await screen.findByRole('button', { name: /Last: .*1,446\.00/ })).toBeInTheDocument();
});

it('says what a customer owes and what is late, and nothing when nothing is owed', async () => {
  const standing: CustomerStanding = { outstanding: '7000.00', creditLimit: '5000.00', creditDays: 15, overdueCount: 2, overdueAmount: '4000.00', oldestDueDate: '2026-05-01' };
  await renderModulePage(<><p>Bill</p><CustomerStandingNote customerId={`${ID}2`} /></>, { permissions, api: { 'GET /sales/customer-standing': standing } });
  expect(await screen.findByText(/Owes .*7,000\.00 of a .*5,000\.00 limit/)).toBeInTheDocument();
  expect(screen.getByText(/2 bills are overdue: .*4,000\.00/)).toBeInTheDocument();
  cleanup();
  await renderModulePage(<><p>Bill</p><CustomerStandingNote customerId={`${ID}2`} /></>, { permissions, api: { 'GET /sales/customer-standing': { ...standing, outstanding: '0.00', overdueCount: 0, overdueAmount: '0.00', oldestDueDate: null } } });
  expect(screen.queryByTestId('customer-standing')).not.toBeInTheDocument();
});

it('adds up quantities for each unit', async () => {
  await renderModulePage(<QuantityTotals lines={[{ quantity: '2.5', unit: 'KG' }, { quantity: '10', unit: 'NOS' }, { quantity: '1.5', unit: 'KG' }, { quantity: '', unit: 'NOS' }, { quantity: '4', unit: undefined }]} />, { permissions, api: {} });
  expect(screen.getByTestId('quantity-totals')).toHaveTextContent('Total quantity 4 KG, 10 NOS');
});
