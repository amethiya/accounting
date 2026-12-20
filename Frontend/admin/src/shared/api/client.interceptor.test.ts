import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, apiFetch } from './client.js';
import { useSessionStore } from '../model/session.store.js';
import { errorResponse, jsonResponse, refreshResultBody, resetSessionForTest, seedStoredSession } from '../testing/sessionTestUtils.js';

/**
 * T-0208 ticket test list — "Client interceptor". `readStoredSession` (used
 * by the refresh flow) touches `window.localStorage`, so — unlike
 * `client.test.ts`'s envelope-mapping tests — these run under the default
 * jsdom environment, not `node`.
 */
describe('apiFetch — interceptor', () => {
  beforeEach(() => {
    resetSessionForTest();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function authenticate(): void {
    seedStoredSession({ refreshToken: 'stored-refresh-token' });
    useSessionStore.setState({
      status: 'authenticated',
      accessToken: 'old-access-token',
      user: { id: 'user-1', email: 'demo@booksERP.dev', fullName: 'Demo User', mfaEnabled: false },
    });
  }

  it('a 401 UNAUTHENTICATED refreshes exactly once and transparently replays the request once', async () => {
    authenticate();
    const fetchMock = vi.fn();
    let callCount = 0;
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      callCount += 1;
      if (url.includes('/auth/refresh')) {
        return Promise.resolve(jsonResponse(200, refreshResultBody()));
      }
      // First call to the real endpoint fails; the replay (call #3 overall) succeeds.
      if (callCount === 1) {
        return Promise.resolve(errorResponse(401, 'UNAUTHENTICATED', 'Access token expired.'));
      }
      return Promise.resolve(jsonResponse(200, { data: 'ok' }));
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiFetch('/sales/invoices')).resolves.toEqual({ data: 'ok' });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    const refreshCalls = fetchMock.mock.calls.filter(([url]) => String(url).includes('/auth/refresh'));
    expect(refreshCalls).toHaveLength(1);
    expect(useSessionStore.getState().status).toBe('authenticated');
    expect(useSessionStore.getState().accessToken).toBe('access-token-2');
  });

  it('a second 401 after the refresh does not loop — one refresh, one replay, then the error propagates', async () => {
    authenticate();
    const fetchMock = vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/auth/refresh')) {
        return Promise.resolve(jsonResponse(200, refreshResultBody()));
      }
      // Every call to the real endpoint — original and replay — still fails.
      return Promise.resolve(errorResponse(401, 'UNAUTHENTICATED', 'Access token expired.'));
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiFetch('/sales/invoices')).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });

    // Original request + refresh + one replay = 3. Not a loop.
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const refreshCalls = fetchMock.mock.calls.filter(([url]) => String(url).includes('/auth/refresh'));
    expect(refreshCalls).toHaveLength(1);
  });

  it('ten parallel requests failing with 401 UNAUTHENTICATED produce exactly one refresh call', async () => {
    authenticate();
    const fetchMock = vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/auth/refresh')) {
        return Promise.resolve(jsonResponse(200, refreshResultBody()));
      }
      // Every call to the real endpoints — original and replay alike — keeps
      // failing, so this asserts purely on the interceptor's single-flight
      // contract (the refresh call count), independent of what each of the
      // ten individual requests eventually resolves or rejects with.
      return Promise.resolve(errorResponse(401, 'UNAUTHENTICATED', 'Access token expired.'));
    });
    vi.stubGlobal('fetch', fetchMock);

    const results = await Promise.allSettled(
      Array.from({ length: 10 }, (_, i) => apiFetch(`/sales/invoices/${i}`)),
    );

    expect(results).toHaveLength(10);
    const refreshCalls = fetchMock.mock.calls.filter(([url]) => String(url).includes('/auth/refresh'));
    expect(refreshCalls).toHaveLength(1);
  });

  it('401 SESSION_REVOKED never triggers a refresh attempt and signs out immediately with the reason intact', async () => {
    authenticate();
    const fetchMock = vi
      .fn()
      .mockResolvedValue(errorResponse(401, 'SESSION_REVOKED', 'Session revoked.'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiFetch('/sales/invoices')).rejects.toMatchObject({ code: 'SESSION_REVOKED' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(useSessionStore.getState().status).toBe('anonymous');
    expect(useSessionStore.getState().signOutReason).toBe('signedOutElsewhere');
  });

  it('regression: a SESSION_REVOKED sign-out racing a sibling UNAUTHENTICATED refresh does not resurrect the session or wipe the reason', async () => {
    authenticate();

    let resolveRefresh!: (value: Response) => void;
    const refreshResponse = new Promise<Response>((resolve) => {
      resolveRefresh = resolve;
    });

    const fetchMock = vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/auth/refresh')) {
        return refreshResponse;
      }
      if (url.includes('/endpoint-a')) {
        return Promise.resolve(errorResponse(401, 'UNAUTHENTICATED', 'Access token expired.'));
      }
      if (url.includes('/endpoint-b')) {
        return Promise.resolve(errorResponse(401, 'SESSION_REVOKED', 'Session revoked.'));
      }
      throw new Error(`Unexpected fetch to ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    // A's 401 UNAUTHENTICATED starts the (single-flight) refresh — deliberately
    // left hanging via the unresolved refreshResponse promise above.
    const promiseA = apiFetch('/endpoint-a').catch((error: unknown) => error);

    await vi.waitFor(() => {
      const refreshCalls = fetchMock.mock.calls.filter(([url]) => String(url).includes('/auth/refresh'));
      expect(refreshCalls).toHaveLength(1);
    });
    // The refresh captured the epoch while the session was still current.
    expect(useSessionStore.getState().sessionEpoch).toBe(0);

    // B's sibling request comes back SESSION_REVOKED while A's refresh is
    // still in flight, and signs out immediately without waiting on it.
    const promiseB = apiFetch('/endpoint-b').catch((error: unknown) => error);
    await vi.waitFor(() => expect(useSessionStore.getState().status).toBe('anonymous'));
    expect(useSessionStore.getState().signOutReason).toBe('signedOutElsewhere');
    expect(useSessionStore.getState().sessionEpoch).toBe(1);

    // Only now does the stale refresh A started land, with a token pair for a
    // session that has since been torn down.
    resolveRefresh(jsonResponse(200, refreshResultBody()));
    await Promise.allSettled([promiseA, promiseB]);

    // The stale refresh must not have resurrected the session or clobbered
    // the SESSION_REVOKED reason (the exact bug this regression test guards).
    expect(useSessionStore.getState().status).toBe('anonymous');
    expect(useSessionStore.getState().signOutReason).toBe('signedOutElsewhere');
    expect(useSessionStore.getState().accessToken).toBeNull();

    const refreshCalls = fetchMock.mock.calls.filter(([url]) => String(url).includes('/auth/refresh'));
    expect(refreshCalls).toHaveLength(1);
  });

  it('a failed refresh (invalid/expired refresh token) clears state without a retry loop', async () => {
    authenticate();
    const fetchMock = vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/auth/refresh')) {
        return Promise.resolve(errorResponse(401, 'UNAUTHENTICATED', 'Refresh token is invalid or expired.'));
      }
      return Promise.resolve(errorResponse(401, 'UNAUTHENTICATED', 'Access token expired.'));
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiFetch('/sales/invoices')).rejects.toBeInstanceOf(ApiError);

    expect(useSessionStore.getState().status).toBe('anonymous');
    // Original request + one refresh attempt. No replay, no further refresh.
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('/auth/login and /auth/refresh are never intercepted — a 401 from either propagates untouched', async () => {
    authenticate();
    const fetchMock = vi.fn().mockResolvedValue(errorResponse(401, 'UNAUTHENTICATED', 'Invalid email or password.'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiFetch('/auth/login', { method: 'POST', body: {} })).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockClear();
    fetchMock.mockResolvedValue(errorResponse(401, 'SESSION_REVOKED', 'Session revoked.'));

    await expect(apiFetch('/auth/refresh', { method: 'POST', body: {} })).rejects.toMatchObject({
      code: 'SESSION_REVOKED',
    });
    // Exempt: no sign-out side effect and no second call from this path alone.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
