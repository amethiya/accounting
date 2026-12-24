import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { RequireAuth } from './RequireAuth.js';
import { LoginPage } from '../../pages/auth/LoginPage.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { loadCopyForTest } from '../../shared/testing/i18nForTest.js';
import { testAuthSuccess, jsonResponse, resetSessionForTest } from '../../shared/testing/sessionTestUtils.js';
import { TranslatedTestProviders } from '../../shared/testing/TranslatedTestProviders.js';

/**
 * T-0208 ticket test list — "Post-login redirect": a deep link while signed
 * out lands on `/login`; after a successful sign-in, lands back on the
 * original path, not `/`.
 */
describe('post-login redirect', () => {
  beforeAll(() => loadCopyForTest('auth'));

  beforeEach(() => {
    resetSessionForTest();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function renderApp(initialPath: string) {
    render(
      <TranslatedTestProviders>
        <MemoryRouter initialEntries={[initialPath]}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/reports/gst-summary"
              element={
                <RequireAuth>
                  <div>GST summary content</div>
                </RequireAuth>
              }
            />
            <Route
              path="/"
              element={
                <RequireAuth>
                  <div>Dashboard content</div>
                </RequireAuth>
              }
            />
          </Routes>
        </MemoryRouter>
      </TranslatedTestProviders>,
    );
  }

  it('sends a deep link visited while signed out to /login, then back to the original path after sign-in', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, testAuthSuccess({ defaultScope: { scopeType: 'platform', scopeId: null } })));
    vi.stubGlobal('fetch', fetchMock);
    useSessionStore.setState({ status: 'anonymous' });

    renderApp('/reports/gst-summary');

    // Deep link while signed out lands on /login, not the requested page.
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByText('GST summary content')).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Email'), 'demo@booksERP.dev');
    await user.type(screen.getByLabelText('Password'), 'Demo@1234');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    // Lands back on the originally requested path, not "/".
    expect(await screen.findByText('GST summary content')).toBeInTheDocument();
    expect(screen.queryByText('Dashboard content')).not.toBeInTheDocument();
  });

  it('lands on / after sign-in when there was no original deep link', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, testAuthSuccess({ defaultScope: { scopeType: 'platform', scopeId: null } })));
    vi.stubGlobal('fetch', fetchMock);
    useSessionStore.setState({ status: 'anonymous' });

    renderApp('/login');

    await user.type(screen.getByLabelText('Email'), 'demo@booksERP.dev');
    await user.type(screen.getByLabelText('Password'), 'Demo@1234');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(screen.getByText('Dashboard content')).toBeInTheDocument());
  });
});
