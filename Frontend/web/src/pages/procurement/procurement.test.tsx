import type { BillMatchView, ReceivableOrder, RequisitionDetail } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BillCheckPage } from './BillCheckPage.js';
import { ReceiveOrderPage } from './ReceiveOrderPage.js';
import { RequisitionPage } from './RequisitionPage.js';
import { RequisitionsPage } from './RequisitionsPage.js';
import { onePage, refusal, renderModulePage, testItem, testParty } from '../../shared/testing/moduleTestUtils.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const line = (n: number, name: string, over = {}) => ({ id: id(n), item: { id: id(n + 50), name }, unit: 'NOS', quantity: '4', rate: '100', note: null, order: null, ...over });
const request: RequisitionDetail = {
  id: id(1), code: 'REQ-00001', title: 'Desks', status: 'submitted', requestedBy: { id: id(9), name: 'Meera' }, neededBy: null, estimate: '800.00', createdAt: '2026-06-01T10:00:00.000Z', version: 3, notes: null, decision: null,
  lines: [line(10, 'Desk'), line(11, 'Chair')],
};
const at = { path: `/procurement/requests/${id(1)}`, route: '/procurement/requests/:id' };
const all = ['procurement.view', 'procurement.create', 'procurement.edit', 'procurement.approve', 'purchase.create', 'purchase.view'];
afterEach(() => vi.unstubAllGlobals());

describe('a request to buy', () => {
  it('needs an item before it is sent, and fills in the last price', async () => {
    const view = await renderModulePage(<RequisitionsPage />, {
      permissions: all,
      api: { 'GET /procurement/requisitions': onePage([]), 'GET /masters/items': onePage([testItem(id(60), 'Desk', { purchaseRate: '95.5' })]), 'POST /procurement/requisitions': request },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Ask for items' }));
    const form = within(await screen.findByRole('dialog'));
    await user.type(form.getByRole('textbox', { name: /^What is it for/ }), 'Desks');
    await user.click(form.getByRole('button', { name: 'Save' }));
    expect(view.sent()).toHaveLength(0);
    await user.click(form.getByRole('combobox', { name: 'Item 1' }));
    await user.click(await screen.findByRole('option', { name: /Desk/ }));
    await user.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(view.sent()[0]?.body).toEqual({ title: 'Desks', neededBy: null, notes: null, lines: [{ itemId: id(60), quantity: '1', rate: '95.5', note: null }] }));
  });

  it('shows why an approval was refused, and offers none without the permission', async () => {
    await renderModulePage(<RequisitionPage />, {
      ...at,
      permissions: all,
      api: { [`GET /procurement/requisitions/${id(1)}`]: request, [`POST /procurement/requisitions/${id(1)}/decision`]: () => refusal(409, 'CONFLICT', 'REQUISITION_OWN_APPROVAL') },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Approve' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText(/Someone else has to approve/)).toBeInTheDocument();
  });

  it('has no approve button for a person who may only ask', async () => {
    await renderModulePage(<RequisitionPage />, { ...at, permissions: ['procurement.view', 'procurement.create'], api: { [`GET /procurement/requisitions/${id(1)}`]: request } });
    await screen.findByText('Waiting for approval');
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
  });

  it('orders only the ticked items', async () => {
    const view = await renderModulePage(<RequisitionPage />, {
      ...at,
      permissions: all,
      api: {
        [`GET /procurement/requisitions/${id(1)}`]: { ...request, status: 'approved' },
        'GET /masters/parties': onePage([testParty(id(30), 'Wood Works')]),
        [`POST /procurement/requisitions/${id(1)}/order`]: { id: id(31) },
      },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Make a purchase order' }));
    const form = within(await screen.findByRole('dialog'));
    await user.click(form.getByRole('checkbox', { name: /Chair/ }));
    expect(form.getByRole('checkbox', { name: /Desk/ })).toBeDisabled();
    await user.click(form.getByRole('combobox', { name: /^Supplier/ }));
    await user.click(await screen.findByRole('option', { name: /Wood Works/ }));
    await user.click(form.getByRole('button', { name: 'Make a purchase order' }));
    await waitFor(() => expect(view.sent()[0]?.body).toEqual({ supplierId: id(30), lineIds: [id(10)] }));
  });
});

it('receives what came, starting from what is left, and sends rejects with a reason', async () => {
  const order: ReceivableOrder = {
    id: id(2), number: 'PO-7', date: '2026-06-01', supplier: { id: id(30), name: 'Wood Works' }, expectedOn: '2026-06-10', daysLate: 2, receivedPercent: '40', toBill: true, godownId: null,
    lines: [
      { id: id(40), item: { id: id(60), name: 'Desk' }, unit: 'NOS', ordered: '10', accepted: '4', billed: '0', remaining: '6' },
      { id: id(41), item: { id: id(61), name: 'Chair' }, unit: 'NOS', ordered: '2', accepted: '2', billed: '0', remaining: '0' },
    ],
  };
  const view = await renderModulePage(<ReceiveOrderPage />, {
    path: `/procurement/receive/${id(2)}`,
    route: '/procurement/receive/:id',
    permissions: all,
    api: { [`GET /procurement/orders/${id(2)}`]: order, 'POST /procurement/receipts': () => refusal(400, 'VALIDATION_FAILED', 'REQUEST_VALIDATION_FAILED', { fieldIssues: { 'lines.0.received': [{ code: 'TOO_LARGE' }] } }) },
  });
  const user = userEvent.setup();
  expect(await screen.findByText('2 days late')).toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: 'Came now: Chair' })).not.toBeInTheDocument();
  await user.type(screen.getByRole('textbox', { name: 'Sent back: Desk' }), '1');
  await user.type(screen.getByRole('textbox', { name: 'Why sent back: Desk' }), 'Scratched');
  await user.click(screen.getByRole('button', { name: 'Receive' }));
  await waitFor(() => expect(view.sent()[0]?.body).toMatchObject({ orderId: id(2), godownId: null, lines: [{ orderLineId: id(40), received: '6', rejected: '1', reason: 'Scratched' }] }));
  expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);
});

it('names what differs on a bill and takes a reason to accept it', async () => {
  const match: BillMatchView = {
    id: id(3), number: null, supplierBillNumber: 'WW-2', date: '2026-06-12', supplier: { id: id(30), name: 'Wood Works' }, total: '649.00', posted: false, status: 'difference', acceptedReason: null,
    lines: [{ id: id(70), item: { id: id(60), name: 'Desk' }, ordered: '10', accepted: '4', billed: '5', orderRate: '100.00', billRate: '110.00', issues: ['not_received', 'rate'] }],
  };
  const view = await renderModulePage(<BillCheckPage />, { permissions: all, api: { 'GET /procurement/bills': onePage([match]), [`POST /procurement/bills/${id(3)}/accept`]: { ...match, status: 'accepted' } } });
  const user = userEvent.setup();
  expect(await screen.findByText('Billed more than received')).toBeInTheDocument();
  expect(screen.getByText('Price differs')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Accept the difference' }));
  const dialog = within(await screen.findByRole('dialog'));
  await user.type(dialog.getByRole('textbox'), 'Agreed on the phone');
  await user.click(dialog.getByRole('button', { name: 'Accept the difference' }));
  await waitFor(() => expect(view.sent()[0]?.body).toEqual({ reason: 'Agreed on the phone' }));
});
