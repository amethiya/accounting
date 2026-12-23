import type { ClientFeeView } from '@books/shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Suspense } from 'react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { SalesClientFeesPage } from './SalesClientFeesPage.js';
import { i18n, initI18n } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { TestProviders } from '../../shared/testing/renderTestUtils.js';
import { jsonResponse, resetSessionForTest, TEST_USER } from '../../shared/testing/sessionTestUtils.js';
import { TEST_BRAND } from '../../shared/testing/testBrand.js';

/** M43: a partner turns its bills to clients into draft invoices. */
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const COMPANY = id(1);
const fee: ClientFeeView = {
  billId: id(30), billNumber: 'SHA-000001', clientName: 'Asha Stores', planName: 'Shop plan', issuedOn: '2026-12-01', periodStart: '2026-12-01', periodEnd: '2026-12-31',
  subtotal: '500.00', total: '500.00', billStatus: 'open', invoice: null,
};
let fetchMock: ReturnType<typeof vi.fn>;
const posts = () => fetchMock.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === 'POST');

function show(rows: ClientFeeView[], { isHouseCompany = true, permissions = ['sales.view', 'sales.create'], at = '/' } = {}) {
  fetchMock.mockImplementation((url: string) =>
    Promise.resolve(
      String(url).includes('/billing/client-fees')
        ? jsonResponse(200, { data: rows, page: 1, pageSize: 50, total: rows.length, totalPages: 1, isHouseCompany })
        : jsonResponse(200, { data: [], page: 1, pageSize: 30, total: 0, totalPages: 0 }),
    ),
  );
  useSessionStore.setState({ permissions });
  render(
    <I18nextProvider i18n={i18n}>
      <TestProviders>
        <MemoryRouter initialEntries={[at]}>
          <Suspense fallback="loading">
            <SalesClientFeesPage />
          </Suspense>
        </MemoryRouter>
      </TestProviders>
    </I18nextProvider>,
  );
}

describe('SalesClientFeesPage', () => {
  beforeAll(() => initI18n({ brand: TEST_BRAND }));
  beforeEach(() => {
    resetSessionForTest();
    useSessionStore.setState({ status: 'authenticated', accessToken: 'token', user: TEST_USER, activeCompanyId: COMPANY, actingContext: { kind: 'company', companyId: COMPANY }, via: { scopeType: 'company', name: 'Sharma & Co' } as never });
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('asks for a service item before it makes any invoice', async () => {
    const user = userEvent.setup();
    show([fee]);
    await user.click((await screen.findAllByLabelText('Select bill SHA-000001, Asha Stores'))[0]!);
    await user.click(screen.getByRole('button', { name: 'Make draft invoices' }));
    expect(screen.getByText('Choose an item.')).toBeInTheDocument();
    await waitFor(() => expect(posts()).toHaveLength(0));
  });

  it('lets someone who may only look see the bills without ticking them', async () => {
    show([fee], { permissions: ['sales.view'] });
    expect((await screen.findAllByText('Asha Stores')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('flags an invoice whose bill was cancelled, and links to it', async () => {
    show([{ ...fee, billStatus: 'void', invoice: { id: id(40), number: 'INV-7', status: 'posted', total: '590.00' } }], { at: '/?status=invoiced' });
    expect((await screen.findAllByRole('link', { name: 'INV-7' }))[0]).toHaveAttribute('href', `/sales/invoices/${id(40)}`);
    expect(screen.getAllByText(/Bill cancelled/).length).toBeGreaterThan(0);
  });

  it("explains itself in a company that is not a firm's own", async () => {
    show([], { isHouseCompany: false });
    expect(await screen.findByText("This company doesn't bill clients for plans")).toBeInTheDocument();
  });
});
