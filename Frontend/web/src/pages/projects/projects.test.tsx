import type { ProjectDetail } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ProjectPage } from './ProjectPage.js';
import { ProjectProfitPage } from './ProjectProfitPage.js';
import { onePage, refusal, renderModulePage, testItem } from '../../shared/testing/moduleTestUtils.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const project: ProjectDetail = {
  id: id(1), code: 'PR-00001', name: 'Office fit-out', customer: { id: id(2), name: 'Asha' }, billing: 'time', status: 'active', endOn: null, hours: '22', unbilled: '4000.00', version: 5, startOn: null, contractValue: null,
  budgetCost: '5000.00', budgetHours: '20', notes: null, figures: { revenue: '9000.00', costs: '1000.00', timeCost: '2000.00', profit: '6000.00' }, entries: [],
};
const time = (n: number, amount: string) => ({ id: id(n), project: { id: id(1), name: 'Office fit-out' }, person: { id: id(3), name: 'Ravi' }, date: '2026-06-01', hours: '2', note: null, billable: true, amount, invoice: null, version: 1 });
const at = { path: `/projects/list/${id(1)}`, route: '/projects/list/:id' };
const all = ['projects.view', 'projects.create', 'projects.edit', 'sales.create'];
const detail = { [`GET /projects/${id(1)}`]: project };
afterEach(() => vi.unstubAllGlobals());

describe('one project', () => {
  it('shows profit and flags what went over plan', async () => {
    await renderModulePage(<ProjectPage />, { ...at, permissions: all, api: detail });
    expect(await screen.findByText('₹6,000.00')).toBeInTheDocument();
    expect(screen.getByText('₹2,000.00', { selector: 'td *, td' })).toBeInTheDocument();
    expect(screen.getAllByText('Over plan')).toHaveLength(1);
  });

  it('hides money and adding entries from someone who may not see profit', async () => {
    await renderModulePage(<ProjectPage />, { ...at, permissions: all, api: { [`GET /projects/${id(1)}`]: { ...project, figures: null } } });
    await screen.findByText('Office fit-out');
    expect(screen.queryByText('Profit')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add from the books' })).not.toBeInTheDocument();
  });

  it('bills only the ticked time', async () => {
    const view = await renderModulePage(<ProjectPage />, {
      ...at,
      permissions: all,
      api: {
        ...detail,
        'GET /projects/time': onePage([time(10, '2000.00'), time(11, '1500.00')]),
        'GET /masters/items': onePage([testItem(id(20), 'Consulting', { itemType: 'service', unit: 'HRS' })]),
        [`POST /projects/${id(1)}/invoice`]: { invoiceId: id(30) },
      },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Make an invoice' }));
    const form = within(await screen.findByRole('dialog'));
    expect(await form.findByText('₹3,500.00')).toBeInTheDocument();
    await user.click(form.getAllByRole('checkbox')[1]!);
    expect(form.getAllByText('₹2,000.00')).toHaveLength(2);
    await user.click(form.getByRole('button', { name: 'Make an invoice' }));
    expect(view.sent()).toHaveLength(0);
    await user.type(form.getByRole('textbox', { name: /^Fixed amount/ }), '500');
    await user.click(form.getByRole('combobox', { name: /^Bill it as/ }));
    await user.click(await screen.findByRole('option', { name: /Consulting/ }));
    await user.click(form.getByRole('button', { name: 'Make an invoice' }));
    await waitFor(() => expect(view.sent()[0]?.body).toEqual({ itemId: id(20), timeIds: [id(10)], fixedAmount: '500.00', description: 'Office fit-out' }));
  });

  it('offers the share still free when an entry is partly used, and shows a refusal', async () => {
    const view = await renderModulePage(<ProjectPage />, {
      ...at,
      permissions: all,
      api: {
        ...detail,
        'GET /projects/entries': onePage([{ id: id(40), number: 'JV-1', date: '2026-06-01', narration: 'Travel', income: '0.00', expense: '100.00', shareLeft: '40' }]),
        [`POST /projects/${id(1)}/entries`]: () => refusal(409, 'CONFLICT', 'PROJECT_CLOSED'),
      },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Add from the books' }));
    await user.click(await screen.findByRole('button', { name: 'Choose JV-1' }));
    expect(await screen.findByText(/This project is finished/)).toBeInTheDocument();
    expect(view.sent()[0]?.body).toEqual({ voucherId: id(40), share: '40' });
  });
});

it('keeps the profit report from people without the permission, without asking the server', async () => {
  const view = await renderModulePage(<ProjectProfitPage />, { permissions: ['projects.view'], api: {} });
  expect(await screen.findByText(/Only people who may see profit/)).toBeInTheDocument();
  expect(view.requests.some((r) => r.path === '/projects/profit')).toBe(false);
});
