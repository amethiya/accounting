import { BUSINESS_CHART_KEYS, DEFAULT_DASHBOARD_LAYOUT, PRACTICE_CHART_KEYS } from '@books/shared';
import type { DashboardChart as Chart, DashboardLayoutView } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DashboardCards, DashboardChart } from './index.js';
import * as api from '../../entities/dashboard/api.js';
import { ChooseCardsButton } from '../../features/choose-dashboard-cards/index.js';
import en from '../../shared/i18n/locales/en/dashboard.json';
import hi from '../../shared/i18n/locales/hi/dashboard.json';
import { useSessionStore } from '../../shared/model/session.store.js';
import { renderPage } from '../../shared/testing/renderPage.js';
import { resetSessionForTest } from '../../shared/testing/sessionTestUtils.js';

/** T-2731, T-2732: one component draws every dashboard chart, and each person chooses their cards. */
const COMPANY = '11111111-1111-4111-8111-111111111111';
const FIRM = '22222222-2222-4222-8222-222222222222';
const getBusinessChart = vi.spyOn(api, 'getBusinessChart');
const getPracticeChart = vi.spyOn(api, 'getPracticeChart');
const getLayout = vi.spyOn(api, 'getDashboardLayout');
const saveLayout = vi.spyOn(api, 'saveDashboardLayout');

const chartOf = (over: Partial<Chart>): Chart => ({
  key: 'topCustomers', unit: 'money', axis: 'name', series: ['current', 'previous'], rows: [], from: '2026-04-01', to: '2026-12-23', generatedAt: '2026-12-23T00:00:00Z', ...over,
});
const table = async (name: string) => within(await screen.findByRole('table', { name })).getAllByRole('row').map((r) => [...r.children].map((c) => c.textContent));

beforeEach(() => {
  resetSessionForTest();
  useSessionStore.setState({ status: 'authenticated', activeCompanyId: COMPANY, contextStatus: 'ready', permissions: ['company.view', 'reports.view'] });
  for (const spy of [getBusinessChart, getPracticeChart, getLayout, saveLayout]) spy.mockReset();
});

describe('a dashboard chart', () => {
  it('shows names and rupees, and opens the report on the same dates', async () => {
    getBusinessChart.mockResolvedValue({ chart: chartOf({ rows: [{ id: 'a', name: 'Asha Stores', values: ['125000.50', '0.00'] }] }) });
    await renderPage(<DashboardChart chart="topCustomers" period="lastFy" />, '/', '/');
    expect(await table('Top five customers')).toEqual([['Name', 'This period', 'Period before'], ['Asha Stores', '₹1,25,000.50', '₹0.00']]);
    expect(getBusinessChart).toHaveBeenCalledWith('topCustomers', 'lastFy');
    expect(screen.getByRole('link', { name: 'Open customer summary' })).toHaveAttribute('href', '/reports/customer-summary?dateFrom=2026-04-01&dateTo=2026-12-23');
  });

  it('says a month still to come has no figure, and gives no link to a page the person cannot open', async () => {
    useSessionStore.setState({ permissions: ['company.view'] });
    getBusinessChart.mockResolvedValue({
      chart: chartOf({ key: 'salesVsLastYear', axis: 'month', series: ['thisYear', 'lastYear'], rows: [{ id: '2026-12', name: null, values: ['10.00', '5.00'] }, { id: '2027-01', name: null, values: [null, '7.00'] }] }),
    });
    await renderPage(<DashboardChart chart="salesVsLastYear" />, '/', '/');
    expect((await table('Sales against last year')).slice(1)).toEqual([['Dec 26', '₹10.00', '₹5.00'], ['Jan 27', '–', '₹7.00']]);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('translates codes: ways to pay, states, late work and work nobody has', async () => {
    getBusinessChart.mockImplementation((key) => Promise.resolve({ chart: chartOf({ key, axis: 'code', series: ['sales'], rows: [{ id: key === 'paymentModes' ? 'upi' : '29', name: null, values: ['5.00'] }, { id: 'others', name: null, values: ['1.00'] }] }) }));
    getPracticeChart.mockResolvedValue({ chart: chartOf({ key: 'workByPerson', unit: 'count', series: ['onTime', 'late'], rows: [{ id: 'unassigned', name: null, values: ['2', '1'] }] }) });
    await renderPage(<><DashboardChart chart="paymentModes" /><DashboardChart chart="salesByState" /><DashboardChart chart="workByPerson" firmId={FIRM} /></>, '/', '/');
    expect((await table('How customers pay you'))[1]).toEqual(['UPI', '₹5.00']);
    expect((await table('Sales by state')).slice(1).map((r) => r[0])).toEqual(['Karnataka', 'Others']);
    expect(await table('Open work by person')).toEqual([['Name', 'On time', 'Late'], ['Not given to anyone', '2', '1']]);
    expect(getPracticeChart).toHaveBeenCalledWith(FIRM, 'workByPerson');
  });

  it('leaves itself out when the server gives no chart, explains an empty one, and can try again after a failure', async () => {
    getBusinessChart.mockImplementation((key) => (key === 'slowPayers' ? Promise.resolve({ chart: chartOf({ key, series: ['overdue'] }) }) : key === 'moneyDue' ? Promise.reject(new Error('down')) : Promise.resolve({ chart: null })));
    await renderPage(<><DashboardChart chart="profitByMonth" /><DashboardChart chart="slowPayers" /><DashboardChart chart="moneyDue" /></>, '/', '/');
    expect(await screen.findByText('No customer is late to pay.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Income, costs and profit')).not.toBeInTheDocument());
    getBusinessChart.mockResolvedValue({ chart: chartOf({ key: 'moneyDue', axis: 'week', series: ['toPay'], rows: [{ id: 'overdue', name: null, values: ['9.00'] }] }) });
    await userEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect((await table('Money due in the next six weeks'))[1]).toEqual(['Late', '₹9.00']);
  });

  it('has words for every chart in both languages', () => {
    for (const key of [...BUSINESS_CHART_KEYS, ...PRACTICE_CHART_KEYS]) for (const file of [en, hi]) expect(Object.values(file.charts[key]).filter(Boolean)).toHaveLength(4);
  });
});

describe('choosing the cards', () => {
  const standard: DashboardLayoutView = { widgets: DEFAULT_DASHBOARD_LAYOUT.practice, isStandard: true };
  const page = (
    <>
      <ChooseCardsButton dashboard="practice" />
      <DashboardCards dashboard="practice" firmId={FIRM} cards={{ clientHealth: <h3>{'Client health card'}</h3> }} />
    </>
  );
  const headings = () => screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);

  beforeEach(() => {
    getPracticeChart.mockImplementation((_firm, key) => Promise.resolve({ chart: chartOf({ key, unit: 'count', series: ['tasks'], rows: [] }) }));
    getLayout.mockResolvedValue(standard);
    saveLayout.mockImplementation((_d, { widgets }) => Promise.resolve(widgets.length ? { widgets, isStandard: false } : standard));
  });

  it('hides and moves cards, saves them, and goes back to standard', async () => {
    await renderPage(page, '/', '/');
    expect(await screen.findByText('Client health card')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Choose cards' }));
    expect(screen.queryByRole('button', { name: 'Back to standard' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Client health' }));
    await userEvent.click(screen.getByRole('button', { name: 'Move Work due in the next six weeks up' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByText('Client health card')).not.toBeInTheDocument());
    expect(headings().slice(0, 2)).toEqual(['Work due in the next six weeks', 'GST returns across your clients']);
    expect(saveLayout.mock.calls[0]![1].widgets.slice(0, 2)).toEqual([{ key: 'clientHealth', shown: false }, { key: 'workDue', shown: true }]);

    await userEvent.click(screen.getByRole('button', { name: 'Choose cards' }));
    await userEvent.click(screen.getByRole('button', { name: 'Back to standard' }));
    expect(await screen.findByText('Client health card')).toBeInTheDocument();
    expect(saveLayout).toHaveBeenLastCalledWith('practice', { widgets: [] });
  });

  it('keeps the panel open with the reason when saving fails, and shows the standard cards when the choice cannot be read', async () => {
    getLayout.mockRejectedValue(new Error('down'));
    saveLayout.mockRejectedValue(new Error('down'));
    await renderPage(page, '/', '/');
    expect(await screen.findByText('Client health card')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Choose cards' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Choose your cards')).toBeInTheDocument();
  });
});
