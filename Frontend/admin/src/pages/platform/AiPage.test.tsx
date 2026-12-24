import { AI_PRESETS } from '@books/shared';
import type { AiSettingsView } from '@books/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { AiPage } from './AiPage.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { i18n, loadCopyForTest } from '../../shared/testing/i18nForTest.js';
import { jsonResponse, resetSessionForTest } from '../../shared/testing/sessionTestUtils.js';
import { TranslatedTestProviders } from '../../shared/testing/TranslatedTestProviders.js';

const T = '2026-12-24T05:00:00.000Z';
const start: AiSettingsView = { version: 1, on: false, provider: 'claude', baseUrl: null, ...AI_PRESETS.claude, rupeesPerDollar: '92.00', monthlyLimit: '2000.00', companyLimit: '100.00', keyEnding: null, tested: null };
const usage = { month: '2026-12', spent: '12.50', limit: '2000.00', asked: 3, failed: 1, companiesAgreed: 2, features: [{ feature: 'bill_read', asked: 3, failed: 1, accepted: 2, dismissed: 0, cost: '12.50' }], companies: [] };

let settings: AiSettingsView;
let calls: { method: string; path: string; body: unknown }[];
let works: boolean;

function answer(method: string, path: string, body: Record<string, unknown>): unknown {
  if (path === '/admin/ai/usage') return usage;
  if (path === '/admin/ai/key') settings = { ...settings, on: false, tested: null, keyEnding: method === 'PUT' ? String(body['key']).slice(-4) : null };
  if (path === '/admin/ai/switch') settings = { ...settings, on: body['on'] === true };
  if (path === '/admin/ai/settings' && method === 'PUT') settings = { ...settings, ...(body as Partial<AiSettingsView>), version: settings.version + 1, on: false, keyEnding: null, tested: null };
  if (path !== '/admin/ai/test') return settings;
  settings = { ...settings, tested: { at: T, ok: works } };
  return { ok: works, problem: works ? null : 'key', settings };
}

function show(permissions = ['settings.view', 'settings.edit'], scopeType: 'platform' | 'partner' = 'platform') {
  resetSessionForTest();
  useSessionStore.setState({ status: 'authenticated', accessToken: 'token', permissions, defaultScope: { scopeType, scopeId: null } });
  render(
    <TranslatedTestProviders>
      <MemoryRouter>
        <AiPage />
      </MemoryRouter>
    </TranslatedTestProviders>,
  );
}

beforeAll(() => loadCopyForTest('ai', 'ui', 'customers', 'common', 'errors', 'validation'));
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

describe('AI help (M57)', () => {
  it('goes from a key to a try to switching on, in that order', async () => {
    const user = userEvent.setup();
    show();
    expect(await screen.findByText('AI is off')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try it' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Switch on' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Enter key' }));
    await user.type(within(screen.getByRole('dialog')).getByLabelText(/^Key/), 'sk-made-up-1234');
    await user.click(screen.getByRole('button', { name: 'Save key' }));
    expect(await screen.findByText('Saved. It ends in 1234.')).toBeInTheDocument();
    expect(calls).toContainEqual({ method: 'PUT', path: '/admin/ai/key', body: { key: 'sk-made-up-1234' } });
    expect(document.body.textContent).not.toContain('sk-made-up');
    expect(screen.getByRole('button', { name: 'Switch on' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Try it' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Switch on' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Switch on' }));
    const confirm = screen.getByRole('alertdialog');
    expect(confirm).toHaveTextContent('Each customer has to agree first.');
    await user.click(within(confirm).getByRole('button', { name: 'Switch on' }));
    expect(await screen.findByRole('button', { name: 'Switch off' })).toBeInTheDocument();
  });

  it('says why a try failed', async () => {
    works = false;
    settings = { ...start, keyEnding: '9999' };
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole('button', { name: 'Try it' }));
    expect(await screen.findByText(/did not accept the key/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Switch on' })).toBeDisabled();
  });

  it('fills in models and prices of another company and warns that it needs its own key', async () => {
    settings = { ...start, keyEnding: '9999' };
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole('radio', { name: /Gemini/ }));
    expect(screen.getByText(/Another company needs another key/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Small model/)).toHaveValue(AI_PRESETS.gemini.small.name);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.find((c) => c.path === '/admin/ai/settings' && c.method === 'PUT')?.body).toMatchObject({ version: 1, provider: 'gemini', baseUrl: null, small: AI_PRESETS.gemini.small, monthlyLimit: '2000.00' }));
  });

  it('shows what it cost', async () => {
    show();
    expect(await screen.findByText('Of ₹2,000.00')).toBeInTheDocument();
    expect(screen.getAllByText('Read a bill').length).toBeGreaterThan(0);
  });

  it('is for the platform only, and changes need the right', async () => {
    show(['settings.view'], 'partner');
    expect(screen.queryByText('Start here')).not.toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });
});
