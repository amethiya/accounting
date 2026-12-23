import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { WebsiteLeadsPage } from './WebsiteLeadsPage.js';
import { i18n, initI18n } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { TestProviders } from '../../shared/testing/renderTestUtils.js';
import { errorResponse, jsonResponse, resetSessionForTest } from '../../shared/testing/sessionTestUtils.js';
import { TEST_BRAND } from '../../shared/testing/testBrand.js';

const LEAD = {
  id: '3f0e8a52-6d0f-4c55-9f43-0a3d5a1f7c11',
  name: 'Meera Shah',
  email: 'meera@example.test',
  phone: null,
  organisation: 'Shah and Co',
  audience: 'accountant',
  message: 'We have 40 clients.',
  locale: 'en',
  status: 'new',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  deleteAfter: '2027-12-01T10:00:00.000Z',
  referralCode: 'ABCD2345',
};

/** T-5003: a small stand-in for the API that remembers changes, so the tests see what staff see. */
function stubApi(initial = [LEAD]) {
  let leads = initial;
  const calls: { method: string; url: URL; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, init?: RequestInit) => {
      const url = new URL(input, 'http://localhost');
      const method = init?.method ?? 'GET';
      const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
      calls.push({ method, url, body });
      if (method === 'PATCH') {
        leads = leads.map((l) => ({ ...l, ...(body as object) }));
        return Promise.resolve(jsonResponse(200, leads[0]));
      }
      if (method === 'DELETE') {
        leads = [];
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      const status = url.searchParams.get('status');
      const data = leads.filter((l) => !status || l.status === status);
      return Promise.resolve(jsonResponse(200, { data, page: 1, pageSize: 50, total: data.length, totalPages: 1 }));
    }),
  );
  return calls;
}

function renderPage(permissions = ['tasks.view', 'tasks.edit']) {
  useSessionStore.setState({ status: 'authenticated', accessToken: 'token', permissions });
  render(
    <TestProviders>
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <WebsiteLeadsPage />
        </MemoryRouter>
      </I18nextProvider>
    </TestProviders>,
  );
}

async function openLead(user: ReturnType<typeof userEvent.setup>) {
  await user.click((await screen.findAllByText('Meera Shah'))[0]!);
  return screen.findByRole('dialog');
}

describe('WebsiteLeadsPage', () => {
  beforeAll(async () => {
    await initI18n({ brand: TEST_BRAND });
    await i18n.loadNamespaces('websiteLeads');
  });
  beforeEach(resetSessionForTest);
  afterEach(() => vi.unstubAllGlobals());

  it('opens a request and moves it along', async () => {
    const calls = stubApi();
    const user = userEvent.setup();
    renderPage();
    const drawer = await openLead(user);
    expect(within(drawer).getByText('We have 40 clients.')).toBeInTheDocument();
    expect(within(drawer).getByText('ABCD2345')).toBeInTheDocument();

    await user.click(within(drawer).getByRole('radio', { name: 'Contacted' }));
    await waitFor(() => expect(within(drawer).getByRole('radio', { name: 'Contacted' })).toBeChecked());
    const patch = calls.find((c) => c.method === 'PATCH');
    expect(patch?.url.pathname).toMatch(new RegExp(`/platform/website-leads/${LEAD.id}$`));
    expect(patch?.body).toEqual({ status: 'contacted' });
  });

  it('deletes only after a confirmation', async () => {
    const calls = stubApi();
    const user = userEvent.setup();
    renderPage();
    const drawer = await openLead(user);
    await user.click(within(drawer).getByRole('button', { name: 'Delete request' }));
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);

    const confirm = await screen.findByRole('alertdialog').catch(() => screen.getAllByRole('dialog').at(-1)!);
    await user.click(within(confirm).getByRole('button', { name: 'Delete request' }));
    await waitFor(() => expect(screen.queryByText('Meera Shah')).not.toBeInTheDocument());
    expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(1);
  });

  it('filters by status', async () => {
    // On a phone the filters sit behind a button; this is the desktop row.
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    const calls = stubApi();
    const user = userEvent.setup();
    renderPage();
    await screen.findAllByText('Meera Shah');
    await user.click(screen.getByRole('radio', { name: 'Closed' }));
    await waitFor(() => expect(calls.at(-1)?.url.searchParams.get('status')).toBe('closed'));
    await waitFor(() => expect(screen.queryByText('Meera Shah')).not.toBeInTheDocument());
  });

  it('shows no change or delete controls to someone who may only read', async () => {
    stubApi();
    const user = userEvent.setup();
    renderPage(['tasks.view']);
    const drawer = await openLead(user);
    expect(within(drawer).queryByRole('radio')).not.toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Delete request' })).not.toBeInTheDocument();
  });

  it('explains a refusal instead of showing an empty list', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(errorResponse(403, 'FORBIDDEN', 'no'))));
    renderPage();
    expect(await screen.findByText('Only platform staff can see website requests.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /try again|retry/i })).not.toBeInTheDocument();
  });
});
