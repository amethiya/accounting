import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from './AuthProvider.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import {
  errorResponse,
  jsonResponse,
  refreshResultBody,
  resetSessionForTest,
  seedStoredSession,
  SESSION_STORAGE_KEY,
} from '../../shared/testing/sessionTestUtils.js';

/**
 * T-0208 ticket test list — "Bootstrap": with a stored refresh token, exactly
 * one `/auth/refresh` call and an authenticated end state; with none, straight
 * to anonymous with zero network calls; with a rejected refresh, anonymous and
 * storage cleared. Plus the "malformed stored blob rehydrates as anonymous"
 * case from "Token storage", which is really a bootstrap-time behaviour.
 */
describe('AuthProvider bootstrap', () => {
  beforeEach(() => {
    resetSessionForTest();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** Answers each bootstrap call by path, as the API does; anything else (the event stream) is refused. */
  function stubApi(permissions: () => Response) {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/auth/refresh')) return Promise.resolve(jsonResponse(200, refreshResultBody()));
      if (url.includes('/me/permissions')) return Promise.resolve(permissions());
      return Promise.resolve(errorResponse(404, 'NOT_FOUND', 'Not found.'));
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('with a stored refresh token, makes exactly one /auth/refresh call and ends with the permissions the server gives', async () => {
    seedStoredSession({ refreshToken: 'stored-refresh-token', permissions: ['sales.create'] });
    const fetchMock = stubApi(() => jsonResponse(200, { scope: null, companyId: null, via: null, permissions: ['sales.view'] }));

    render(
      <AuthProvider>
        <div>App content</div>
      </AuthProvider>,
    );

    await waitFor(() => expect(screen.getByText('App content')).toBeInTheDocument());

    expect(useSessionStore.getState().status).toBe('authenticated');
    expect(useSessionStore.getState().accessToken).toBe('access-token-2');
    // The stored snapshot is only advisory: the server's answer replaces it (T-0603 D2).
    await waitFor(() => expect(useSessionStore.getState().permissions).toEqual(['sales.view']));
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('/auth/refresh'))).toHaveLength(1);
  });

  it('keeps the stored permissions when the server cannot be asked', async () => {
    seedStoredSession({ refreshToken: 'stored-refresh-token', permissions: ['sales.create'] });
    const fetchMock = stubApi(() => errorResponse(500, 'INTERNAL', 'Something went wrong.'));

    render(
      <AuthProvider>
        <div>App content</div>
      </AuthProvider>,
    );

    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/me/permissions'))).toBe(true));
    await waitFor(() => expect(useSessionStore.getState().contextStatus).toBe('ready'));
    expect(useSessionStore.getState().permissions).toEqual(['sales.create']);
  });

  it('with no stored refresh token, goes straight to anonymous with zero network calls', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    render(
      <AuthProvider>
        <div>App content</div>
      </AuthProvider>,
    );

    await waitFor(() => expect(useSessionStore.getState().status).toBe('anonymous'));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('with a rejected refresh, ends anonymous and clears storage', async () => {
    seedStoredSession({ refreshToken: 'expired-refresh-token' });
    const fetchMock = vi
      .fn()
      .mockResolvedValue(errorResponse(401, 'UNAUTHENTICATED', 'Refresh token is invalid or expired.'));
    vi.stubGlobal('fetch', fetchMock);

    render(
      <AuthProvider>
        <div>App content</div>
      </AuthProvider>,
    );

    await waitFor(() => expect(useSessionStore.getState().status).toBe('anonymous'));
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it('with a corrupt stored blob, rehydrates as anonymous instead of crashing', async () => {
    window.localStorage.setItem(SESSION_STORAGE_KEY, '{not valid json');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    render(
      <AuthProvider>
        <div>App content</div>
      </AuthProvider>,
    );

    await waitFor(() => expect(useSessionStore.getState().status).toBe('anonymous'));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
