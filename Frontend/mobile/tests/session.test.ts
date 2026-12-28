import * as SecureStore from 'expo-secure-store';

import { api, ApiError, buildHeaders, query, toApiError } from '../src/shared/api/client';
import { parseServerAddress, resolveApiUrl } from '../src/shared/config';
import { resumeSession } from '../src/shared/session/start';
import { useSession } from '../src/shared/session/store';
import { parseStoredSession } from '../src/shared/session/types';

const user = { id: 'u1', email: 'a@b.test', fullName: 'Asha' };
const company = { kind: 'company', id: 'c1', name: 'Shop' } as const;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const refused = (code: string, reason?: string) => json(401, { error: { code, message: 'x', ...(reason ? { reason } : {}) } });
const server = jest.fn<Promise<Response>, [string, RequestInit]>();
const calls = (path: string) => server.mock.calls.filter(([url]) => url.endsWith(path));

beforeEach(async () => {
  server.mockReset();
  globalThis.fetch = server as unknown as typeof fetch;
  await useSession.getState().end(null);
});
const signIn = async () => {
  await useSession.getState().begin({ refreshToken: 'r1', user, workspace: company }, 'a1');
  useSession.setState({ status: 'signedIn' });
};

describe('requests', () => {
  it('names one workspace, never two', () => {
    expect(buildHeaders({}, 'tok', company)).toMatchObject({ Authorization: 'Bearer tok', 'X-Company-Id': 'c1' });
    const firm = buildHeaders({}, 'tok', { kind: 'firm', id: 'f1', name: 'Firm' });
    expect(firm['X-Scope']).toBe('ca_firm:f1');
    expect(firm['X-Company-Id']).toBeUndefined();
    const admin = buildHeaders({}, 'tok', { kind: 'platform', id: 'platform', name: '' });
    expect(admin['X-Scope']).toBe('platform');
    expect(admin['X-Company-Id']).toBeUndefined();
    // A client opened from the firm's list.
    expect(buildHeaders({ workspace: { kind: 'company', id: 'c9' } }, 'tok', { kind: 'firm', id: 'f1', name: 'Firm' })).toMatchObject({ 'X-Company-Id': 'c9' });
    expect(buildHeaders({ workspace: null }, 'tok', company)['X-Company-Id']).toBeUndefined();
  });

  it('leaves the content type of an upload to the upload', () => {
    expect(buildHeaders({ body: new FormData() }, null, null)['Content-Type']).toBeUndefined();
  });

  it('reads the server error, nulls and all, and survives an HTML one', () => {
    expect(toApiError(409, JSON.stringify({ error: { code: 'CONFLICT', reason: 'X', message: 'm', params: { a: null, b: 1 } } }))).toMatchObject({ reason: 'X', params: { b: 1 } });
    expect(toApiError(502, '<html>')).toMatchObject({ status: 502, code: 'INTERNAL' });
  });

  it('drops empty filters', () => {
    expect(query('/x', { search: '', overdue: undefined, page: 1 })).toBe('/x?page=1');
  });
});

describe('session', () => {
  it('swaps an expired token once for many requests, and saves the new one', async () => {
    await signIn();
    server.mockImplementation((url, init) => {
      if (url.endsWith('/auth/refresh')) return Promise.resolve(json(200, { accessToken: 'a2', refreshToken: 'r2' }));
      const fresh = (init.headers as Record<string, string>).Authorization === 'Bearer a2';
      return Promise.resolve(fresh ? json(200, { ok: true }) : refused('UNAUTHENTICATED'));
    });
    await Promise.all([api('/a'), api('/b'), api('/c')]);
    expect(calls('/auth/refresh')).toHaveLength(1);
    expect(await SecureStore.getItemAsync('bookserp.session')).toContain('"r2"');
    expect(await SecureStore.getItemAsync('bookserp.session')).not.toContain('a2');
  });

  it('signs out when the account signs in elsewhere', async () => {
    await signIn();
    server.mockResolvedValue(refused('SESSION_REVOKED'));
    await expect(api('/a')).rejects.toBeInstanceOf(ApiError);
    expect(useSession.getState()).toMatchObject({ status: 'signedOut', signOutReason: 'signedOutElsewhere', user: null });
    expect(await SecureStore.getItemAsync('bookserp.session')).toBeNull();
  });

  it('never resends a request that lost its signal', async () => {
    await signIn();
    server.mockRejectedValue(new TypeError('network'));
    await expect(api('/review/items/1/approve', { method: 'POST', body: {} })).rejects.toMatchObject({ status: 0 });
    expect(server).toHaveBeenCalledTimes(1);
    expect(useSession.getState().status).toBe('signedIn');
  });

  it('keeps the saved session when opened offline, and resumes later', async () => {
    await SecureStore.setItemAsync('bookserp.session', JSON.stringify({ refreshToken: 'r1', user, workspace: company }));
    server.mockRejectedValueOnce(new TypeError('network'));
    await resumeSession();
    expect(useSession.getState().status).toBe('offline');
    server.mockResolvedValueOnce(json(200, { accessToken: 'a2', refreshToken: 'r2' }));
    await resumeSession();
    expect(useSession.getState()).toMatchObject({ status: 'signedIn', accessToken: 'a2', workspace: company });
  });

  it('ignores damaged storage', () => {
    expect(parseStoredSession('{nope')).toBeNull();
    expect(parseStoredSession('{"user":{"id":"u"}}')).toBeNull();
    expect(parseStoredSession(JSON.stringify({ refreshToken: 'r', user, workspace: { kind: 'odd', id: 'x' } }))?.workspace).toBeNull();
  });
});

describe('server address', () => {
  it('uses the computer running the dev server, and insists on a real address in a release', () => {
    expect(resolveApiUrl(undefined, '192.168.1.5:8081', true)).toBe('http://192.168.1.5:3200/api/v1');
    expect(resolveApiUrl('https://x.test/api/v1/', undefined, false)).toBe('https://x.test/api/v1');
    expect(() => resolveApiUrl(undefined, undefined, false)).toThrow('EXPO_PUBLIC_API_URL');
  });
});

describe('server address in a test build', () => {
  it.each([
    ['192.168.1.5', 'http://192.168.1.5:3200/api/v1'],
    [' 192.168.1.5:4000/ ', 'http://192.168.1.5:4000/api/v1'],
    ['http://192.168.1.5', 'http://192.168.1.5/api/v1'],
    ['Books.example.com', 'https://books.example.com/api/v1'],
    ['https://books.example.com/other/v1/', 'https://books.example.com/other/v1'],
  ])('reads %s', (typed, url) => expect(parseServerAddress(typed)).toBe(url));

  it.each(['', '   ', 'my computer', 'ftp://x.test'])('refuses %p', (typed) => expect(parseServerAddress(typed)).toBeNull());
});
