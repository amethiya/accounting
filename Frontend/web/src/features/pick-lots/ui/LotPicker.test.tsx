import type { LotChoices, LotPick, StockDirection } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LotPicker } from './LotPicker.js';
import { featuresOn } from '../../../shared/testing/featureSwitches.js';
import { renderModulePage } from '../../../shared/testing/moduleTestUtils.js';

const item = { id: '00000000-0000-4000-8000-000000000010', name: 'Paracetamol' };
const batches: LotChoices = {
  tracking: 'batch',
  tracksExpiry: true,
  withoutLot: '0',
  lots: [
    { code: 'B-1', expiryOn: '2026-01-31', quantity: '4', expired: true },
    { code: 'B-2', expiryOn: '2027-06-30', quantity: '10', expired: false },
  ],
};
const serials: LotChoices = { tracking: 'serial', tracksExpiry: false, withoutLot: '0', lots: ['SN-1', 'SN-2', 'SN-3'].map((code) => ({ code, expiryOn: null, quantity: '1', expired: false })) };
const picked = vi.fn();

function Line({ direction, quantity, start = [] }: { direction: StockDirection; quantity: string; start?: LotPick[] }) {
  const [lots, setLots] = useState(start);
  return (
    <LotPicker
      item={item}
      quantity={quantity}
      direction={direction}
      value={lots}
      onChange={(next) => {
        picked(next);
        setLots(next);
      }}
    />
  );
}
const show = (line: React.ReactElement, choices: LotChoices, on = true) =>
  renderModulePage(<div data-testid="page">page{line}</div>, {
    permissions: ['inventory.view', 'company.view'],
    api: { 'GET /settings/document-defaults': on ? featuresOn('stock_batches') : featuresOn(), 'GET /inventory/lots/choices': choices },
  });
afterEach(() => {
  picked.mockReset();
  vi.unstubAllGlobals();
});

describe('choosing batches on a line', () => {
  it('stays out of the way when the company does not use batches', async () => {
    const view = await show(<Line direction="out" quantity="5" />, batches, false);
    await waitFor(() => expect(view.requests).toHaveLength(1));
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(view.requests.some((r) => r.path.includes('lots'))).toBe(false);
  });

  it('takes goods from the batches in stock, marks an expired one, and refuses more than the line', async () => {
    await show(<Line direction="out" quantity="5" />, batches);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Choose batches: Paracetamol' }));
    const box = within(await screen.findByRole('dialog'));
    expect(box.getByText('Expired 31-01-2026')).toBeInTheDocument();
    await user.type(box.getByLabelText('Quantity from B-2'), '6');
    await user.click(box.getByRole('button', { name: 'Done' }));
    expect(box.getByRole('alert')).toHaveTextContent('This is more than the quantity on the line.');
    expect(picked).not.toHaveBeenCalled();
    await user.clear(box.getByLabelText('Quantity from B-2'));
    await user.type(box.getByLabelText('Quantity from B-2'), '5');
    await user.click(box.getByRole('button', { name: 'Done' }));
    expect(picked).toHaveBeenCalledWith([{ code: 'B-2', quantity: '5' }]);
    expect(await screen.findByTestId('lot-list')).toHaveTextContent('B-2 × 5');
  });

  it('asks for the batch and its expiry date when goods come in, and knows a batch already recorded', async () => {
    await show(<Line direction="in" quantity="12" />, batches);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Add batches: Paracetamol' }));
    const box = within(await screen.findByRole('dialog'));
    expect(box.getByLabelText('Quantity 1')).toHaveValue('12');
    await user.type(box.getByLabelText('Batch number 1'), 'B-9');
    await user.click(box.getByRole('button', { name: 'Done' }));
    expect(box.getByRole('alert')).toHaveTextContent('Enter the expiry date.');
    await user.clear(box.getByLabelText('Batch number 1'));
    await user.type(box.getByLabelText('Batch number 1'), 'b-2');
    expect(box.getByLabelText('Expiry date 1')).toHaveValue('2027-06-30');
    await user.click(box.getByRole('button', { name: 'Done' }));
    expect(picked).toHaveBeenCalledWith([{ code: 'b-2', quantity: '12', expiryOn: '2027-06-30' }]);
  });

  it('ticks a scanned serial number and says when one is not in stock', async () => {
    await show(<Line direction="out" quantity="2" />, serials);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Choose serial numbers: Paracetamol' }));
    const box = within(await screen.findByRole('dialog'));
    const scan = box.getByLabelText('Scan or type a serial number');
    await user.type(scan, 'SN-9{Enter}');
    expect(box.getByText('This serial number is not in stock here.')).toBeInTheDocument();
    await user.clear(scan);
    await user.type(scan, 'sn-2{Enter}');
    expect(box.getByRole('checkbox', { name: 'SN-2' })).toBeChecked();
    expect(box.getByText('1 of 2 chosen')).toBeInTheDocument();
    await user.click(box.getByRole('button', { name: 'Done' }));
    expect(picked).toHaveBeenCalledWith([{ code: 'SN-2', quantity: '1' }]);
    expect(await screen.findByText('Fewer than the quantity on this line.')).toBeInTheDocument();
  });

  it('reads serial numbers that arrive, one per line', async () => {
    await show(<Line direction="in" quantity="2" />, serials);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Add serial numbers: Paracetamol' }));
    const box = within(await screen.findByRole('dialog'));
    await user.type(box.getByLabelText(/Serial numbers/), 'SN-7{Enter}SN-8');
    await user.click(box.getByRole('button', { name: 'Done' }));
    expect(picked).toHaveBeenCalledWith([{ code: 'SN-7', quantity: '1' }, { code: 'SN-8', quantity: '1' }]);
  });
});
