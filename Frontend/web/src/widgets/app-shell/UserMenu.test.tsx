import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { UserMenu } from './UserMenu.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { loadTestStrings } from '../../shared/testing/loadTestStrings.js';
import { errorResponse, resetSessionForTest, seedStoredSession, SESSION_STORAGE_KEY } from '../../shared/testing/sessionTestUtils.js';
import { TranslatedTestProviders } from '../../shared/testing/TranslatedTestProviders.js';

/**
 * T-0208 ticket test list — "Logout": calls `POST /auth/logout`, clears store
 * and storage, redirects to `/login`; still clears everything even when the
 * logout call itself errors.
 */
describe('UserMenu — logout', () => {
  beforeAll(() => loadTestStrings());

  beforeEach(() => {
    resetSessionForTest();
    seedStoredSession();
    useSessionStore.setState({
      status: 'authenticated',
      accessToken: 'access-token',
      user: { id: 'user-1', email: 'demo@booksERP.dev', fullName: 'Demo User', mfaEnabled: false },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function renderUserMenu() {
    render(
      <TranslatedTestProviders>
        <MemoryRouter initialEntries={['/dashboard']}>
          <Routes>
            <Route path="/dashboard" element={<UserMenu />} />
            <Route path="/login" element={<div>Login page</div>} />
          </Routes>
        </MemoryRouter>
      </TranslatedTestProviders>,
    );
  }

  async function openMenuAndLogOut() {
    const user = userEvent.setup();
    renderUserMenu();
    await user.click(screen.getByRole('button', { expanded: false }));
    await user.click(screen.getByRole('menuitem', { name: /log out/i }));
  }

  it('calls POST /auth/logout, clears store and storage, and redirects to /login', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    await openMenuAndLogOut();

    expect(await screen.findByText('Login page')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(String(url)).toContain('/auth/logout');
    expect(useSessionStore.getState().status).toBe('anonymous');
    expect(useSessionStore.getState().accessToken).toBeNull();
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it('still clears store and storage and redirects even when the logout call errors', async () => {
    const fetchMock = vi.fn().mockResolvedValue(errorResponse(500, 'INTERNAL', 'Something went wrong.'));
    vi.stubGlobal('fetch', fetchMock);

    await openMenuAndLogOut();

    expect(await screen.findByText('Login page')).toBeInTheDocument();
    expect(useSessionStore.getState().status).toBe('anonymous');
    expect(useSessionStore.getState().accessToken).toBeNull();
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });
});
