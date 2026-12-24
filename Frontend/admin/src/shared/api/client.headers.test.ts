import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { apiFetch } from './client.js';
import { useSessionStore } from '../model/session.store.js';
import { jsonResponse, resetSessionForTest } from '../testing/sessionTestUtils.js';

/**
 * T-0208 ticket test list — "Header attachment": `Authorization` present when
 * a token is held, absent when not; `X-Company-Id` sent from
 * `activeCompanyId` by default and overridable per call.
 */
describe('apiFetch — header attachment', () => {
  beforeEach(() => {
    resetSessionForTest();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function headersFromLastCall(fetchMock: ReturnType<typeof vi.fn>): Headers {
    const lastCall = fetchMock.mock.calls.at(-1) as [RequestInfo | URL, RequestInit];
    return new Headers(lastCall[1].headers);
  }

  it('attaches Authorization when a token is held', async () => {
    useSessionStore.setState({ accessToken: 'held-access-token' });
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    await apiFetch('/sales/invoices');

    expect(headersFromLastCall(fetchMock).get('Authorization')).toBe('Bearer held-access-token');
  });

  it('omits Authorization when no token is held', async () => {
    useSessionStore.setState({ accessToken: null });
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    await apiFetch('/health');

    expect(headersFromLastCall(fetchMock).has('Authorization')).toBe(false);
  });

  it('sends X-Company-Id from activeCompanyId by default', async () => {
    useSessionStore.setState({ activeCompanyId: 'company-42' });
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    await apiFetch('/sales/invoices');

    expect(headersFromLastCall(fetchMock).get('X-Company-Id')).toBe('company-42');
  });

  it('omits X-Company-Id when no company is active', async () => {
    useSessionStore.setState({ activeCompanyId: null });
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    await apiFetch('/sales/invoices');

    expect(headersFromLastCall(fetchMock).has('X-Company-Id')).toBe(false);
  });

  it('lets an explicit options.companyId override activeCompanyId for a single call', async () => {
    useSessionStore.setState({ activeCompanyId: 'company-42' });
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    await apiFetch('/sales/invoices', { companyId: 'company-99' });

    expect(headersFromLastCall(fetchMock).get('X-Company-Id')).toBe('company-99');
  });
});
