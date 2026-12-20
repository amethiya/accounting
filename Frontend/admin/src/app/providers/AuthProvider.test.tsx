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

  it('with a stored refresh token, makes exactly one /auth/refresh call and ends authenticated', async () => {
    seedStoredSession({ refreshToken: 'stored-refresh-token', permissions: ['sales.create'] });
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, refreshResultBody()));
    vi.stubGlobal('fetch', fetchMock);

    render(
      <AuthProvider>
        <div>App content</div>
      </AuthProvider>,
    );

    await waitFor(() => expect(screen.getByText('App content')).toBeInTheDocument());

    expect(useSessionStore.getState().status).toBe('authenticated');
    expect(useSessionStore.getState().accessToken).toBe('access-token-2');
    expect(useSessionStore.getState().permissions).toEqual(['sales.create']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toContain('/auth/refresh');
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
