import type { EntitlementsView } from '@books/shared';
import { render, screen, waitFor } from '@testing-library/react';
import { Suspense } from 'react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { PlanGate } from './PlanGate.js';
import { i18n, initI18n } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { TestProviders } from '../../shared/testing/renderTestUtils.js';
import { errorResponse, jsonResponse, resetSessionForTest, TEST_USER } from '../../shared/testing/sessionTestUtils.js';
import { TEST_BRAND } from '../../shared/testing/testBrand.js';

/** T-2202: what the plan does to a page inside the shell. */
const COMPANY = '11111111-1111-4111-8111-111111111111';
const base: EntitlementsView = {
  hasPlan: true, planName: 'Solo', state: 'active', readOnly: false, trialEndsAt: null, readOnlyFrom: null, lockedFeatures: [], usage: [], managedBy: 'self',
};
let fetchMock: ReturnType<typeof vi.fn>;

function show(path: string, response: Response, permissions: string[] = ['settings.view']) {
  fetchMock.mockResolvedValue(response);
  useSessionStore.setState({ permissions });
  render(
    <I18nextProvider i18n={i18n}>
      <TestProviders>
        <MemoryRouter>
          <Suspense fallback="loading">
            <PlanGate path={path}>
              <p>Page content</p>
            </PlanGate>
          </Suspense>
        </MemoryRouter>
      </TestProviders>
    </I18nextProvider>,
  );
}

describe('PlanGate', () => {
  beforeAll(() => initI18n({ brand: TEST_BRAND }));
  beforeEach(() => {
    resetSessionForTest();
    useSessionStore.setState({
      status: 'authenticated', accessToken: 'token', user: TEST_USER, contextStatus: 'ready', activeCompanyId: COMPANY,
      actingContext: { kind: 'company', companyId: COMPANY }, via: { scopeType: 'company', name: 'Acme' } as never,
    });
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('replaces a GST page with a locked page and a way to the plan', async () => {
    show('/gst/gstr1', jsonResponse(200, { ...base, lockedFeatures: ['feature.gst_working'] }));
    expect(await screen.findByText('This is not in your plan')).toBeInTheDocument();
    expect(screen.queryByText('Page content')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See plan and billing' })).toHaveAttribute('href', '/settings/billing');
  });

  it('keeps GST settings open, because every invoice needs them', async () => {
    show('/gst/settings', jsonResponse(200, { ...base, lockedFeatures: ['feature.gst_working'] }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.getByText('Page content')).toBeInTheDocument();
    expect(screen.queryByText('This is not in your plan')).not.toBeInTheDocument();
  });

  it('keeps a sales page readable and says why it cannot be changed', async () => {
    show('/sales/invoices', jsonResponse(200, { ...base, lockedFeatures: ['feature.sales'] }));
    expect(await screen.findByText(/This part is not in your plan/)).toBeInTheDocument();
    expect(screen.getByText('Page content')).toBeInTheDocument();
  });

  it('sends a user without settings access to the accountant when the accountant holds the plan', async () => {
    show('/sales/invoices', jsonResponse(200, { ...base, readOnly: true, managedBy: 'partner' }), []);
    expect(await screen.findByText(/not change anything until the plan is paid for/)).toBeInTheDocument();
    expect(screen.getByText('Your accountant manages this plan. Ask them to change it.')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('never locks a page because the plan could not be read', async () => {
    show('/gst/gstr1', errorResponse(500, 'INTERNAL_ERROR', 'broken'));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.getByText('Page content')).toBeInTheDocument();
  });
});
