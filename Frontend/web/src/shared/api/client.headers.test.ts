import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { apiFetch } from './client.js';
import { useSessionStore } from '../model/session.store.js';
import { jsonResponse, resetSessionForTest } from '../testing/sessionTestUtils.js';

/**
 * T-0208 ticket test list — "Header attachment": `Authorization` present when
 * a token is held, absent when not; `X-Company-Id` sent from
 * the store's acting context by default and overridable per call (T-0603 D1).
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

  it('sends X-Company-Id from the acting company by default', async () => {
    useSessionStore.getState().setActingContext({ kind: 'company', companyId: 'company-42' });
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    await apiFetch('/sales/invoices');

    expect(headersFromLastCall(fetchMock).get('X-Company-Id')).toBe('company-42');
  });

  it('omits X-Company-Id when no company is active', async () => {
    useSessionStore.getState().setActingContext(null);
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    await apiFetch('/sales/invoices');

    expect(headersFromLastCall(fetchMock).has('X-Company-Id')).toBe(false);
  });

  it('sends X-Scope, and no company, when acting for a firm', async () => {
    useSessionStore.getState().setActingContext({ kind: 'scope', scopeType: 'ca_firm', scopeId: 'firm-7' });
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    await apiFetch('/practice/clients');

    expect(headersFromLastCall(fetchMock).get('X-Scope')).toBe('ca_firm:firm-7');
    expect(headersFromLastCall(fetchMock).has('X-Company-Id')).toBe(false);
  });

  it('lets an explicit options.companyId override the acting company for a single call', async () => {
    useSessionStore.getState().setActingContext({ kind: 'company', companyId: 'company-42' });
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    await apiFetch('/sales/invoices', { companyId: 'company-99' });

    expect(headersFromLastCall(fetchMock).get('X-Company-Id')).toBe('company-99');
  });
});
