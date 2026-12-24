import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AgentSalesPage, AgentSummaryPage } from './AgentReportPages.js';
import { renderModulePage } from '../../shared/testing/moduleTestUtils.js';

const RAVI = '00000000-0000-4000-9000-000000000001';
const BILL = '00000000-0000-4000-9000-000000000002';
const RETURN = '00000000-0000-4000-9000-000000000003';
const meta = (key: string) => ({ key, generatedAt: '2026-12-23T10:00:00.000Z', range: { from: '2026-04-01', to: '2026-12-31' }, currency: 'INR', warnings: [] });
const paging = (total: number) => ({ page: 1, pageSize: 50, total, totalPages: 1 });
const item = (key: string) => ({ key, group: 'registers', canExport: true, canPrint: true, favourite: false });
const figures = { invoiceCount: 2, sales: '1000.00', returns: '100.00', netSales: '900.00', commission: '22.50' };
const api = {
  'GET /reports/catalog': { groups: [{ group: 'registers', items: [item('agent_summary'), item('agent_sales')] }], favourites: [] },
  'GET /accounting/settings': { booksStartDate: '2025-04-01', lockedThrough: null, financialYearStartMonth: 4, hasPostedVouchers: true, currentFinancialYear: { label: '2026-27', startDate: '2026-04-01', endDate: '2027-03-31' } },
  'GET /sales/agents': { data: [{ id: RAVI, name: 'Ravi Mehta', phone: null, email: null, commissionPercent: '2.5', notes: null, status: 'active', version: 1, invoiceCount: 2 }] },
  'GET /reports/agent-summary': { data: [{ agentId: RAVI, name: 'Ravi Mehta', ...figures }, { agentId: null, name: null, ...figures, commission: '0.00' }], ...paging(2), totals: figures, meta: meta('agent_summary') },
  'GET /reports/agent-sales': {
    data: [
      { id: BILL, docType: 'sales_invoice', number: 'INV/1', date: '2026-12-01', agentId: RAVI, agentName: 'Ravi Mehta', customerName: 'Sharma Traders', taxable: '1000.00', commissionPercent: '2.5', commission: '25.00' },
      { id: RETURN, docType: 'credit_note', number: 'CN/1', date: '2026-12-02', agentId: RAVI, agentName: 'Ravi Mehta', customerName: 'Sharma Traders', taxable: '-100.00', commissionPercent: '2.5', commission: '-2.50' },
    ],
    ...paging(2),
    totals: { taxable: '900.00', commission: '22.50' },
    meta: meta('agent_sales'),
  },
};
const ALL = ['reports.view', 'sales.view'];
afterEach(() => vi.unstubAllGlobals());

describe('agent reports', () => {
  it('opens one agent for the same dates, and groups sales without an agent', async () => {
    await renderModulePage(<AgentSummaryPage />, { permissions: ALL, api, path: '/reports/agent-summary?dateFrom=2026-04-01&dateTo=2026-12-20', route: '/reports/agent-summary' });
    const link = await screen.findByRole('link', { name: 'Ravi Mehta' });
    expect(link).toHaveAttribute('href', `/reports/agent-sales?dateFrom=2026-04-01&dateTo=2026-12-20&agentId=${RAVI}`);
    const none = screen.getByText('No agent').closest('tr')!;
    expect(within(none).queryByRole('link')).not.toBeInTheDocument();
  });
  it('links each bill and each return to its own page', async () => {
    await renderModulePage(<AgentSalesPage />, { permissions: ALL, api, path: '/reports/agent-sales', route: '/reports/agent-sales' });
    expect(await screen.findByRole('link', { name: 'INV/1' })).toHaveAttribute('href', `/sales/invoices/${BILL}`);
    expect(screen.getByRole('link', { name: 'CN/1' })).toHaveAttribute('href', `/sales/credit-notes/${RETURN}`);
  });
  it('asks the server for the chosen agent only', async () => {
    const page = await renderModulePage(<AgentSalesPage />, { permissions: ALL, api, path: '/reports/agent-sales', route: '/reports/agent-sales' });
    const user = userEvent.setup();
    await screen.findByRole('link', { name: 'INV/1' });
    await user.click(screen.getByRole('combobox', { name: 'Agent' }));
    await user.click(await screen.findByRole('option', { name: 'Ravi Mehta' }));
    await waitFor(() => expect(page.requests.filter((r) => r.path === '/reports/agent-sales').at(-1)?.query.get('agentId')).toBe(RAVI));
  });
});
