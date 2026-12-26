import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Ticker } from './Ticker.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { featuresOn } from '../../shared/testing/featureSwitches.js';
import { renderModulePage } from '../../shared/testing/moduleTestUtils.js';

/** T-6709: the moving strip under the top bar. */
const items = [
  { key: 'cash', amount: '25000.00', count: null, date: null, state: 'plain' },
  { key: 'bank', amount: '-1200.00', count: null, date: null, state: 'late' },
  { key: 'gstDue', amount: null, count: null, date: '2026-12-20', state: 'late' },
  { key: 'tdsDue', amount: '2360.00', count: null, date: '2027-01-07', state: 'plain' },
  { key: 'lowStock', amount: null, count: 3, date: null, state: 'soon' },
];
const open = async (features = featuresOn('ticker')) => {
  const page = await renderModulePage(<><p>Page</p><Ticker /></>, { permissions: ['company.view'], api: { 'GET /settings/document-defaults': features, 'GET /dashboard/ticker': { enabled: true, items } } });
  act(() => useSessionStore.setState({ actingContext: { kind: 'company', companyId: '00000000-0000-4000-8000-000000000001' } }));
  return page;
};
beforeEach(() => {
  window.localStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe('the ticker', () => {
  it('shows each figure once to a screen reader, linked to its page', async () => {
    await open();
    const strip = within(await screen.findByRole('region', { name: 'Moving figures' }));
    expect(strip.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/reports/cash-book', '/banking', '/gst/gstr3b', '/tds', '/inventory/stock']);
    expect(strip.getByRole('link', { name: /GST return/ })).toHaveTextContent('was due 20-12-2026');
    expect(strip.getByRole('link', { name: /TDS and TCS to pay/ })).toHaveTextContent('₹2,360.00by 07-01-2027');
    expect(strip.getByRole('link', { name: /low in stock/ })).toHaveTextContent('3');
  });

  it('stops with its button, and stays stopped next time', async () => {
    await open();
    const user = userEvent.setup();
    expect(await screen.findByTestId('ticker-run')).toHaveClass('animate-ticker');
    await user.click(screen.getByRole('button', { name: 'Stop the moving figures' }));
    expect(screen.getByTestId('ticker-run')).not.toHaveClass('animate-ticker');
    expect(screen.getByRole('button', { name: 'Start the moving figures' })).toBeInTheDocument();
    expect(window.localStorage.getItem('books:ticker:paused:v1')).toBe('1');
  });

  it('asks for nothing when the company has not switched it on', async () => {
    const page = await open(featuresOn());
    await waitFor(() => expect(page.requests.some((r) => r.path === '/settings/document-defaults')).toBe(true));
    expect(screen.queryByTestId('ticker')).not.toBeInTheDocument();
    expect(page.requests.some((r) => r.path === '/dashboard/ticker')).toBe(false);
  });
});
