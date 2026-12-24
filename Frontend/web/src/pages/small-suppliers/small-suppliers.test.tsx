import type { SmallBillView, SmallSupplierSummary, SmallSupplierView } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SmallSuppliersPage } from './SmallSuppliersPage.js';
import { onePage, renderModulePage } from '../../shared/testing/moduleTestUtils.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const summary: SmallSupplierSummary = {
  today: '2026-12-23',
  late: { count: 1, amount: '1180.00' },
  soon: { count: 0, amount: '0.00' },
  byYearEnd: { count: 1, amount: '1180.00' },
  yearEnd: '2027-03-31',
  notAsked: 3,
};
const bill: SmallBillView = {
  id: id(1),
  type: 'purchase_bill',
  number: 'B-9',
  supplier: { id: id(2), name: 'Meera Tools' },
  size: 'micro',
  billDate: '2026-12-01',
  countedFrom: '2026-12-01',
  acceptedOn: null,
  daysAllowed: 15,
  payBy: '2026-12-16',
  daysLeft: -7,
  balance: '1180.00',
  state: 'late',
};
const supplier: SmallSupplierView = {
  id: id(2),
  name: 'Meera Tools',
  size: null,
  udyamNumber: null,
  isTrader: false,
  agreedDays: null,
  daysAllowed: null,
  checkedOn: null,
  version: 0,
};
const api = {
  'GET /small-suppliers/summary': summary,
  'GET /small-suppliers/bills': onePage([bill]),
  'GET /small-suppliers/suppliers': onePage([supplier]),
  [`PUT /small-suppliers/suppliers/${id(2)}`]: { ...supplier, size: 'micro', daysAllowed: 45, version: 1 },
  [`PUT /small-suppliers/bills/purchase_bill/${id(1)}/accepted`]: bill,
};
const all = ['purchase.view', 'purchase.edit'];
afterEach(() => vi.unstubAllGlobals());

describe('small suppliers', () => {
  it('shows each bill with its last day and how late it is', async () => {
    await renderModulePage(<SmallSuppliersPage />, { permissions: all, api });
    const row = within(await screen.findByRole('row', { name: /Meera Tools/ }));
    expect(row.getByText('16-12-2026')).toBeInTheDocument();
    expect(row.getByText('7 days late')).toBeInTheDocument();
    expect(row.getByText('15 days')).toBeInTheDocument();
  });

  it('filters the bills from a card', async () => {
    const page = await renderModulePage(<SmallSuppliersPage />, { permissions: all, api });
    await userEvent.setup().click(await screen.findByRole('button', { name: /Past the last day/ }));
    await waitFor(() =>
      expect(
        page.requests
          .filter((r) => r.path === '/small-suppliers/bills')
          .at(-1)!
          .query.get('show'),
      ).toBe('late'),
    );
  });

  it('records what the certificate says', async () => {
    const page = await renderModulePage(<SmallSuppliersPage />, { permissions: all, api });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Suppliers not asked yet/ }));
    await user.click(within(await screen.findByRole('row', { name: /Meera Tools/ })).getByRole('button', { name: 'Record details' }));
    const form = within(await screen.findByRole('dialog'));
    await user.click(form.getByRole('button', { name: 'Save' }));
    expect(await form.findAllByRole('alert')).not.toHaveLength(0);
    await user.type(form.getByLabelText(/^Udyam/), 'udyam-mh-18-0012345');
    await user.type(form.getByLabelText(/^Days to pay/), '45');
    await user.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(page.sent()).toHaveLength(1));
    expect(page.sent()[0]!.body).toMatchObject({ size: 'micro', isTrader: false, agreedDays: 45, udyamNumber: 'UDYAM-MH-18-0012345', version: 0 });
  });

  it('counts a bill from the day the goods were accepted', async () => {
    const page = await renderModulePage(<SmallSuppliersPage />, { permissions: all, api });
    const user = userEvent.setup();
    await user.click(within(await screen.findByRole('row', { name: /Meera Tools/ })).getByRole('button', { name: 'Change start day' }));
    const form = within(await screen.findByRole('dialog'));
    await user.type(form.getByLabelText(/^Goods or services accepted/), '2026-12-05');
    await user.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(page.sent()[0]?.body).toEqual({ acceptedOn: '2026-12-05' }));
  });

  it('gives a viewer nothing to change', async () => {
    await renderModulePage(<SmallSuppliersPage />, { permissions: ['purchase.view'], api });
    await screen.findByText('Meera Tools');
    expect(screen.queryByRole('button', { name: 'Change start day' })).not.toBeInTheDocument();
  });
});
