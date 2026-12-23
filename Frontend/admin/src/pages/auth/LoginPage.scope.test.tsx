import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { LoginPage } from './LoginPage.js';
import { apiFetch } from '../../shared/api/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { I18nextProvider, i18n, loadCopyForTest } from '../../shared/testing/i18nForTest.js';
import { TestProviders } from '../../shared/testing/renderTestUtils.js';
import { jsonResponse, resetSessionForTest, testAuthSuccess } from '../../shared/testing/sessionTestUtils.js';

/** M44: someone with several roles gets no default scope from the server; the portal finds their place itself. */
const PARTNER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const scope = (scopeType: string, scopeId: string | null, name: string) => ({ scopeType, scopeId, name, roles: [{ slug: 'r', name: `${name} role` }] });

describe('admin login without a default scope', () => {
  let calls: { path: string; headers: Headers }[];

  beforeAll(() => loadCopyForTest('auth'));

  beforeEach(() => {
    resetSessionForTest();
    useSessionStore.setState({ status: 'anonymous' });
    calls = [];
  });
  afterEach(() => vi.unstubAllGlobals());

  async function signIn(scopes: object[]) {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init: RequestInit) => {
        const path = String(url).replace(/^.*\/api\/v1/, '');
        calls.push({ path, headers: new Headers(init.headers) });
        if (path === '/auth/login') return Promise.resolve(jsonResponse(200, testAuthSuccess({ defaultScope: null, permissions: [] })));
        if (path.startsWith('/me/scopes')) return Promise.resolve(jsonResponse(200, { data: scopes, page: 1, pageSize: 100, total: scopes.length, totalPages: 1 }));
        return Promise.resolve(jsonResponse(200, { scope: null, companyId: null, via: null, permissions: ['company.view'] }));
      }),
    );
    const user = userEvent.setup();
    render(
      <I18nextProvider i18n={i18n}>
        <TestProviders>
          <MemoryRouter initialEntries={['/login']}>
            <LoginPage />
          </MemoryRouter>
        </TestProviders>
      </I18nextProvider>,
    );
    await user.type(screen.getByLabelText('Email'), 'owner@test.local');
    await user.type(screen.getByLabelText('Password'), 'Secret@12345');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    return user;
  }

  it("enters a partner owner's one partner, and names it on every later call", async () => {
    await signIn([scope('partner', PARTNER, 'Sharma'), scope('ca_firm', OTHER, 'Sharma firm')]);
    await waitFor(() => expect(useSessionStore.getState().status).toBe('authenticated'));
    expect(useSessionStore.getState()).toMatchObject({ defaultScope: { scopeType: 'partner', scopeId: PARTNER }, permissions: ['company.view'] });
    await apiFetch('/admin/partners');
    expect(calls.at(-1)?.headers.get('X-Scope')).toBe(`partner:${PARTNER}`);
  });

  it('asks which partner when there are several', async () => {
    const user = await signIn([scope('partner', PARTNER, 'Sharma'), scope('partner', OTHER, 'Gupta')]);
    await user.click(await screen.findByRole('button', { name: /Gupta/ }));
    await waitFor(() => expect(useSessionStore.getState().defaultScope?.scopeId).toBe(OTHER));
  });

  it('refuses an account with no platform or partner role, and ends the login', async () => {
    await signIn([scope('ca_firm', OTHER, 'Some firm')]);
    expect(await screen.findByText("This account can't use the admin portal")).toBeInTheDocument();
    expect(useSessionStore.getState().status).toBe('anonymous');
    expect(calls.at(-1)?.path).toBe('/auth/logout');
  });
});
