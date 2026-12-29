import type { GstConnectView } from '@books/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { GstConnectionPage } from './GstConnectionPage.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { i18n, loadCopyForTest } from '../../shared/testing/i18nForTest.js';
import { jsonResponse, resetSessionForTest } from '../../shared/testing/sessionTestUtils.js';
import { TranslatedTestProviders } from '../../shared/testing/TranslatedTestProviders.js';

const start: GstConnectView = { version: 1, on: false, provider: 'sample', baseUrl: null, isLive: false, keyEnding: null, tested: null, companies: 0 };
let settings: GstConnectView;
let calls: { method: string; path: string; body: unknown }[];
let works: boolean;

function answer(method: string, path: string, body: Record<string, unknown>): unknown {
  const at = path.replace('/admin/gst-connection', '');
  if (at === '/key') settings = { ...settings, on: false, tested: null, keyEnding: method === 'PUT' ? String(body['key']).slice(-4) : null };
  if (at === '/switch') settings = { ...settings, on: body['on'] === true };
  if (at === '' && method === 'PUT') settings = { ...settings, ...(body as Partial<GstConnectView>), version: settings.version + 1, on: false, keyEnding: null, tested: null };
  if (at !== '/test') return settings;
  settings = { ...settings, tested: { at: '2026-12-29T05:00:00.000Z', ok: works } };
  return { ok: works, problem: works ? null : 'key', settings };
}
function show(permissions = ['settings.view', 'settings.edit'], scopeType: 'platform' | 'partner' = 'platform') {
  resetSessionForTest();
  useSessionStore.setState({ status: 'authenticated', accessToken: 'token', permissions, defaultScope: { scopeType, scopeId: null } });
  render(
    <TranslatedTestProviders>
      <MemoryRouter>
        <GstConnectionPage />
      </MemoryRouter>
    </TranslatedTestProviders>,
  );
}

beforeAll(() => loadCopyForTest('gstConnection', 'ui', 'customers', 'common', 'errors', 'validation'));
beforeEach(async () => {
  await i18n.changeLanguage('en');
  settings = start;
  calls = [];
  works = true;
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit) => {
      const call = { method: init.method ?? 'GET', path: String(url).replace(/^.*\/api\/v1/, ''), body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : {} };
      calls.push(call);
      return Promise.resolve(jsonResponse(200, answer(call.method, call.path, call.body as Record<string, unknown>)));
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('the e-invoice connection', () => {
  it('switches practice on without a key, and says that it is practice', async () => {
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole('button', { name: 'Switch on' }));
    const ask = screen.getByRole('alertdialog');
    expect(ask).toHaveTextContent('nothing reaches the government');
    await user.click(within(ask).getByRole('button', { name: 'Switch on' }));
    expect(await screen.findByText('On, practice only')).toBeInTheDocument();
  });

  it('goes from the account to the key, a try and switching on', async () => {
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole('radio', { name: /ClearTax/ }));
    await user.type(screen.getByLabelText(/Address of its service/), 'https://api.example.test/');
    await user.click(screen.getByRole('checkbox', { name: /This is the real account/ }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.at(-1)).toEqual({ method: 'PUT', path: '/admin/gst-connection', body: { version: 1, provider: 'cleartax', baseUrl: 'https://api.example.test', isLive: true } }));
    expect(await screen.findByRole('button', { name: 'Switch on' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Enter key' }));
    await user.type(within(screen.getByRole('dialog')).getByLabelText(/^Key/), 'made-up-1234');
    await user.click(screen.getByRole('button', { name: 'Save key' }));
    expect(await screen.findByText('Saved. It ends in 1234.')).toBeInTheDocument();
    works = false;
    await user.click(screen.getByRole('button', { name: 'Try it' }));
    expect(await screen.findByText(/did not accept the key/)).toBeInTheDocument();
    works = true;
    await user.click(screen.getByRole('button', { name: 'Try it' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Switch on' })).toBeEnabled());
  });

  it('is for the platform only', () => {
    show(['settings.view'], 'partner');
    expect(screen.queryByText('Start here')).not.toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });
});
