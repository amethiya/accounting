import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { refreshSession } from './session-refresh.js';
import {
  errorResponse,
  jsonResponse,
  refreshResultBody,
  resetSessionForTest,
  seedStoredSession,
  TEST_USER,
} from '../testing/sessionTestUtils.js';

describe('refreshSession', () => {
  beforeEach(() => {
    resetSessionForTest();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubFetch(answer: () => Response) {
    const fetchMock = vi.fn((_url: string, _init: RequestInit) => Promise.resolve(answer()));
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('asks with the cookie and the user it expects, and never handles a refresh token', async () => {
    seedStoredSession();
    const fetchMock = stubFetch(() => jsonResponse(200, refreshResultBody()));

    const outcome = await refreshSession();

    expect(outcome).toMatchObject({ kind: 'ok', tokens: { accessToken: 'access-token-2' }, snapshot: { user: { id: TEST_USER.id } } });
    const init = fetchMock.mock.calls[0]![1];
    expect(init.credentials).toBe('include');
    expect(new Headers(init.headers).get('X-Session-Client')).toBe('admin');
    expect(JSON.parse(init.body as string)).toEqual({ userId: TEST_USER.id });
  });

  it('does not call the API when nobody is signed in', async () => {
    const fetchMock = stubFetch(() => jsonResponse(200, refreshResultBody()));
    expect(await refreshSession()).toEqual({ kind: 'none' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('gives up its answer when another tab signed in as somebody else meanwhile', async () => {
    seedStoredSession();
    stubFetch(() => {
      seedStoredSession({ user: { ...TEST_USER, id: 'user-2' } });
      return jsonResponse(200, refreshResultBody());
    });
    expect(await refreshSession()).toEqual({ kind: 'none' });
  });

  it('says why the session ended, and keeps it when the server is only unavailable', async () => {
    seedStoredSession();
    stubFetch(() => errorResponse(401, 'UNAUTHENTICATED', 'Signed in elsewhere.', 'SESSION_SUPERSEDED'));
    expect(await refreshSession()).toEqual({ kind: 'ended', reason: 'signedOutElsewhere' });
    stubFetch(() => errorResponse(503, 'INTERNAL', 'Down.'));
    expect(await refreshSession()).toMatchObject({ kind: 'transient' });
  });
});
