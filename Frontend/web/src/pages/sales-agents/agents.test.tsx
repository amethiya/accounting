import type { AgentView } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SalesAgentsPage } from './SalesAgentsPage.js';
import { SetInvoiceAgentAction } from '../../features/set-invoice-agent/index.js';
import { refusal, renderModulePage } from '../../shared/testing/moduleTestUtils.js';
import { testProforma, testSalesDefaults } from '../../shared/testing/salesFixtures.js';

const id = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`;
const agent = (n: number, name: string, over: Partial<AgentView> = {}): AgentView => ({ id: id(n), name, phone: null, email: null, commissionPercent: '2.5', notes: null, status: 'active', version: 4, invoiceCount: 3, ...over });
const agents = { data: [agent(1, 'Ravi Mehta', { phone: '98200 11223' }), agent(2, 'Old Broker', { status: 'inactive' })] };
const ALL = ['sales.view', 'sales.create', 'sales.edit', 'reports.view'];
const api = { 'GET /sales/defaults': testSalesDefaults, 'GET /sales/agents': agents };
const page = { path: '/sales/agents', route: '/sales/agents' };
afterEach(() => vi.unstubAllGlobals());

describe('agents page', () => {
  it('lists agents with their commission and finds one by phone', async () => {
    await renderModulePage(<SalesAgentsPage />, { ...page, permissions: ALL, api });
    const user = userEvent.setup();
    const row = (await screen.findByText('Ravi Mehta')).closest('tr')!;
    expect(within(row).getByText('2.5%')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sales by agent' })).toHaveAttribute('href', '/reports/agent-summary');
    await user.type(screen.getByRole('searchbox'), '98200');
    await waitFor(() => expect(screen.queryByText('Old Broker')).not.toBeInTheDocument());
    expect(screen.getByText('Ravi Mehta')).toBeInTheDocument();
  });
  it('adds an agent, with no commission read as zero', async () => {
    const view = await renderModulePage(<SalesAgentsPage />, { ...page, path: '/sales/agents?new=1', permissions: ALL, api: { ...api, 'POST /sales/agents': agent(3, 'Asha') } });
    const user = userEvent.setup();
    const form = within(await screen.findByRole('dialog'));
    await user.type(form.getByLabelText(/^Name/), 'Asha');
    await user.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(view.sent()[0]?.body).toEqual({ name: 'Asha', phone: null, email: null, commissionPercent: '0', notes: null, status: 'active' }));
  });
  it('says when the name is taken', async () => {
    await renderModulePage(<SalesAgentsPage />, { ...page, path: '/sales/agents?new=1', permissions: ALL, api: { ...api, 'POST /sales/agents': refusal(409, 'CONFLICT', 'SALES_AGENT_NAME_TAKEN') } });
    const user = userEvent.setup();
    const form = within(await screen.findByRole('dialog'));
    await user.type(form.getByLabelText(/^Name/), 'Ravi Mehta');
    await user.click(form.getByRole('button', { name: 'Save' }));
    expect(await form.findByText('There is already an agent with this name.')).toBeInTheDocument();
  });
  it('switches an agent off from the row', async () => {
    const view = await renderModulePage(<SalesAgentsPage />, { ...page, permissions: ALL, api: { ...api, [`PUT /sales/agents/${id(1)}`]: agent(1, 'Ravi Mehta') } });
    const user = userEvent.setup();
    await user.click(await screen.findByText('Ravi Mehta'));
    const form = within(await screen.findByRole('dialog'));
    await user.click(form.getByRole('checkbox', { name: /^Active/ }));
    await user.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(view.sent()[0]?.body).toMatchObject({ status: 'inactive', expectedVersion: 4 }));
  });
  it('leaves the page when agents are switched off for the company', async () => {
    const off = { ...testSalesDefaults, features: { ...testSalesDefaults.features, salesAgents: false } };
    await renderModulePage(<SalesAgentsPage />, { ...page, permissions: ALL, api: { ...api, 'GET /sales/defaults': off } });
    expect(await screen.findByTestId('elsewhere')).toBeInTheDocument();
  });
});

describe('agent of a posted invoice', () => {
  const invoice = { ...testProforma, docType: 'sales_invoice' as const, status: 'posted' as const };
  const put = `PUT /sales/invoices/${invoice.id}/agent`;
  it('fills in the usual commission and offers only active agents', async () => {
    const onChanged = vi.fn();
    const view = await renderModulePage(<SetInvoiceAgentAction doc={invoice} onChanged={onChanged} />, { permissions: ALL, api: { ...api, [put]: { document: invoice } } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Set agent' }));
    const form = within(await screen.findByRole('dialog'));
    await user.click(form.getByRole('combobox'));
    expect(screen.queryByRole('option', { name: /Old Broker/ })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('option', { name: /Ravi Mehta/ }));
    const rate = form.getByLabelText(/^Commission/);
    expect(rate).toHaveValue('2.5');
    await user.clear(rate);
    await user.type(rate, '3');
    await user.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(view.sent()[0]?.body).toEqual({ expectedVersion: invoice.version, agentId: id(1), agentCommissionPercent: '3' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });
  it('is not offered on a draft', async () => {
    await renderModulePage(<><p>ready</p><SetInvoiceAgentAction doc={{ ...invoice, status: 'draft' }} onChanged={vi.fn()} /></>, { permissions: ALL, api });
    expect(screen.queryByRole('button', { name: 'Set agent' })).not.toBeInTheDocument();
  });
});
