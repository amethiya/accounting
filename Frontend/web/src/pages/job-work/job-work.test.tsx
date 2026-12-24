import type { JobChallan, JobOrderDetail, JobOutList } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { JobChallanPage } from './JobChallanPage.js';
import { JobOrderPage } from './JobOrderPage.js';
import { JobOrdersPage } from './JobOrdersPage.js';
import { JobOutPage } from './JobOutPage.js';
import { JobRegisterPage } from './JobRegisterPage.js';
import { featuresOn } from '../../shared/testing/featureSwitches.js';
import { onePage, refusal, renderModulePage, testItem, testParty } from '../../shared/testing/moduleTestUtils.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const cloth = { item: { id: id(10), name: 'Cloth' }, unit: 'MTR', tracking: 'none' as const, planned: '20', given: '12', used: '4', lost: '1', returned: '0', out: '7', onHand: '30' };
const order: JobOrderDetail = {
  id: id(1), code: 'JW-00001', side: 'sent', party: { id: id(3), name: 'Stitch Works' }, item: { id: id(5), name: 'Shirt' }, unit: 'NOS', quantity: '10', finished: '2', status: 'in_progress', dueOn: '2026-12-31', late: false, version: 4,
  rate: '50.00', fromGodownId: null, toGodownId: null, awayGodownId: id(9), notes: null, cancelReason: null, tracking: 'none', tracksExpiry: false, delivered: '0', ready: '0',
  materials: [cloth], cost: { materials: '500.00', charge: '100.00', perUnit: '300.00' },
  moves: [
    { id: id(31), kind: 'finish', date: '2026-12-12', challanNumber: null, reference: 'SW/9', note: null, charge: '100.00', latest: true, lines: [{ role: 'material', item: cloth.item, unit: 'MTR', quantity: '4', lost: '1', unitCost: '100', lots: [] }, { role: 'product', item: { id: id(5), name: 'Shirt' }, unit: 'NOS', quantity: '2', lost: '0', unitCost: '300', lots: [] }] },
    { id: id(30), kind: 'material', date: '2026-12-10', challanNumber: 'JC-00001', reference: null, note: null, charge: null, latest: false, lines: [{ role: 'material', item: cloth.item, unit: 'MTR', quantity: '12', lost: '0', unitCost: '100', lots: [] }] },
  ],
};
const received: JobOrderDetail = { ...order, side: 'received', party: { id: id(4), name: 'Fashion House' }, finished: '6', delivered: '2', ready: '4', awayGodownId: null, moves: [] };
const at = { path: `/job-work/orders/${id(1)}`, route: '/job-work/orders/:id' };
const all = ['manufacturing.view', 'manufacturing.create', 'manufacturing.edit', 'manufacturing.delete', 'accounting.view', 'company.view', 'inventory.view'];
const base = { 'GET /settings/document-defaults': featuresOn('job_work'), 'GET /inventory/godowns': onePage([]), 'GET /masters/items': onePage([testItem(id(5), 'Shirt'), testItem(id(10), 'Cloth')]) };
const showOrder = (o: JobOrderDetail, api: Record<string, unknown> = {}, permissions = all) => renderModulePage(<JobOrderPage />, { ...at, permissions, api: { ...base, [`GET /job-work/orders/${id(1)}`]: o, ...api } });
const press = async (user: ReturnType<typeof userEvent.setup>, name: string) => user.click(await screen.findByRole('button', { name }));
const dialog = async () => within(await screen.findByRole('dialog'));
afterEach(() => vi.unstubAllGlobals());

describe('a job sent to a workshop', () => {
  it('shows what the workshop still has, the cost and a link to the challan', async () => {
    await showOrder(order);
    expect(await screen.findByText('Stitch Works')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'With the workshop' })).toBeInTheDocument();
    expect(screen.getByText('₹300.00')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'JC-00001' })).toHaveAttribute('href', `/job-work/challans/${id(30)}`);
    expect(screen.getAllByRole('button', { name: 'Undo' })).toHaveLength(1);
  });

  it('starts sending from what is still to go', async () => {
    const view = await showOrder(order, { [`POST /job-work/orders/${id(1)}/goods`]: order });
    const user = userEvent.setup();
    await press(user, 'Send material');
    const box = await dialog();
    expect(box.getByLabelText('Quantity 1')).toHaveValue('8');
    await user.click(box.getByRole('button', { name: 'Send material' }));
    await waitFor(() => expect(view.sent()[0]?.body).toMatchObject({ kind: 'material', lines: [{ itemId: id(10), quantity: '8' }] }));
  });

  it('works out the material for the units finished, and leaves the charge to the job rate', async () => {
    const view = await showOrder(order, { [`POST /job-work/orders/${id(1)}/finish`]: order });
    const user = userEvent.setup();
    await press(user, 'Receive finished goods');
    const box = await dialog();
    const good = box.getByLabelText(/Good units finished/);
    expect(good).toHaveValue('8');
    // Eight units plan 16 metres, but only 7 are out.
    expect(box.getByLabelText('Used: Cloth')).toHaveValue('7');
    await user.clear(good);
    await user.type(good, '3');
    expect(box.getByLabelText('Used: Cloth')).toHaveValue('6');
    await user.type(box.getByLabelText('Lost or spoiled: Cloth'), '1');
    await user.click(box.getByRole('button', { name: 'Receive finished goods' }));
    await waitFor(() => expect(view.sent()).toHaveLength(1));
    const body = view.sent()[0]?.body as Record<string, unknown>;
    expect(body).toMatchObject({ quantity: '3', used: [{ itemId: id(10), quantity: '6', lost: '1' }], own: [] });
    expect(body).not.toHaveProperty('charge');
  });

  it('says why more cannot come back than is out', async () => {
    await showOrder(order, { [`POST /job-work/orders/${id(1)}/goods`]: () => refusal(409, 'CONFLICT', 'JOB_MORE_THAN_OUT', { params: { item: 'Cloth', available: '7' } }) });
    const user = userEvent.setup();
    await press(user, 'Take back unused');
    const box = await dialog();
    await user.click(box.getByRole('button', { name: 'Take back unused' }));
    expect(await box.findByText('Only 7 of "Cloth" is left on this job.')).toBeInTheDocument();
  });

  it('can end early only when nothing is out', async () => {
    const view = await showOrder({ ...order, materials: [{ ...cloth, returned: '7', out: '0' }] }, { [`POST /job-work/orders/${id(1)}/close`]: { ...order, status: 'done' } });
    const user = userEvent.setup();
    await press(user, 'Finish early');
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Finish early' }));
    await waitFor(() => expect(view.sent()[0]).toMatchObject({ path: `/job-work/orders/${id(1)}/close`, body: { version: 4 } }));
  });

  it('hides costs and buttons from someone who may only look', async () => {
    await showOrder({ ...order, cost: null, rate: null }, {}, ['manufacturing.view', 'company.view']);
    await screen.findByText('Stitch Works');
    expect(screen.queryByText('Cost of one finished unit')).not.toBeInTheDocument();
    for (const name of ['Send material', 'Receive finished goods', 'Undo', 'Finish early']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
  });
});

describe('a job done for a customer', () => {
  it('delivers the finished goods that are waiting', async () => {
    const view = await showOrder(received, { [`POST /job-work/orders/${id(1)}/goods`]: received });
    const user = userEvent.setup();
    expect(await screen.findByText('4 NOS')).toBeInTheDocument();
    await press(user, 'Deliver finished goods');
    await user.click((await dialog()).getByRole('button', { name: 'Deliver finished goods' }));
    await waitFor(() => expect(view.sent()[0]?.body).toMatchObject({ kind: 'deliver', lines: [{ itemId: id(5), quantity: '4' }] }));
  });
});

describe('the job list', () => {
  it('adds a job with its material', async () => {
    const view = await renderModulePage(<JobOrdersPage />, {
      permissions: all,
      api: { ...base, 'GET /job-work/orders': onePage([]), 'GET /masters/parties': onePage([testParty(id(3), 'Stitch Works')]), 'POST /job-work/orders': order },
    });
    const user = userEvent.setup();
    await press(user, 'New job');
    const box = await dialog();
    const pick = async (label: string | RegExp, option: RegExp) => {
      await user.click(box.getByRole('combobox', { name: label }));
      await user.click(await screen.findByRole('option', { name: option }));
    };
    await pick(/Workshop or customer/, /Stitch Works/);
    await pick(/What is made/, /Shirt/);
    await user.type(box.getByLabelText(/Quantity to make/), '10');
    await user.type(box.getByLabelText(/Work charge per unit/), '50');
    await pick('Item 1', /Cloth/);
    await user.type(box.getByLabelText('Quantity 1'), '20');
    await user.click(box.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(view.sent()[0]?.body).toMatchObject({ side: 'sent', partyId: id(3), itemId: id(5), quantity: '10', rate: '50.00', fromGodownId: null, materials: [{ itemId: id(10), quantity: '20' }] }),
    );
  });
});

describe('job work papers', () => {
  it('lists what is still out with the day it is due back', async () => {
    const row: JobOutList['rows'][number] = { order: { id: id(1), code: 'JW-00001' }, party: order.party, item: cloth.item, unit: 'MTR', quantity: '7', since: '2025-12-20', returnBy: '2026-12-19', daysLeft: -4, value: '700.00' };
    const view = await renderModulePage(<JobOutPage />, { permissions: all, api: { ...base, 'GET /job-work/out': { rows: [row], totalValue: '700.00' } } });
    expect(await screen.findByText('Over one year')).toBeInTheDocument();
    expect(screen.getByText('19-12-2026')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('radio', { name: 'With you' }));
    await waitFor(() => expect(view.requests.some((r) => r.query.get('side') === 'received')).toBe(true));
  });

  it('prints a challan that says it is not a sale', async () => {
    const challan: JobChallan = {
      number: 'JC-00001', date: '2026-12-10', side: 'sent', kind: 'material', orderCode: 'JW-00001', note: null, total: '1200.00',
      from: { name: 'Meera Stores', address: 'Pune', gstin: '27AAPFU0939F1ZV', stateCode: '27' }, to: { name: 'Stitch Works', address: 'Nashik', gstin: null, stateCode: '27' },
      lines: [{ name: 'Cloth', hsnCode: '5208', unit: 'MTR', quantity: '12', lots: [{ code: 'R-1', expiryOn: null, quantity: '12' }], value: '1200.00' }],
    };
    await renderModulePage(<JobChallanPage />, { path: `/job-work/challans/${id(30)}`, route: '/job-work/challans/:id', permissions: all, api: { [`GET /job-work/moves/${id(30)}/challan`]: challan } });
    expect(await screen.findByText('Goods sent for job work. This is not a sale.')).toBeInTheDocument();
    expect(screen.getByText('Stitch Works')).toBeInTheDocument();
    expect(screen.getByTestId('lot-list')).toHaveTextContent('R-1 × 12');
  });

  it('asks the register for the kind of job and the dates chosen', async () => {
    const view = await renderModulePage(<JobRegisterPage />, { permissions: all, api: { ...base, 'GET /job-work/register': { rows: [] } } });
    expect(await screen.findByText('Nothing moved in these dates')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('radio', { name: 'Done for a customer' }));
    await waitFor(() => expect(view.requests.some((r) => r.query.get('side') === 'received' && r.query.get('from')?.endsWith('-01'))).toBe(true));
  });
});
