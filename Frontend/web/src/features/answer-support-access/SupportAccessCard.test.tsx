import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { SupportAccessCard } from './SupportAccessCard.js';
import { i18n, initI18n } from '../../shared/i18n/index.js';
import { TestProviders } from '../../shared/testing/renderTestUtils.js';
import { jsonResponse, resetSessionForTest } from '../../shared/testing/sessionTestUtils.js';
import { TEST_BRAND } from '../../shared/testing/testBrand.js';

const COMPANY = '33333333-3333-4333-8333-333333333333';
const ACCESS = '44444444-4444-4444-8444-444444444444';
const row = (state: string) => ({
  id: ACCESS, company: { id: COMPANY, name: 'Gupta Traders' }, requestedBy: { userId: ACCESS, fullName: 'Meera' }, reason: 'GST total looks wrong', state,
  requestedAt: '2026-12-01T00:00:00.000Z', decidedBy: null, decidedAt: null, expiresAt: state === 'active' ? '2026-12-02T00:00:00.000Z' : null, endedBy: null, endedAt: null, isMine: false,
});

/** M46: the company's own yes or no to platform support. */
describe('SupportAccessCard', () => {
  let posts: string[];
  beforeAll(async () => {
    await initI18n({ brand: TEST_BRAND });
    await i18n.changeLanguage('en');
    await i18n.loadNamespaces(['practice', 'common']);
  });
  beforeEach(() => {
    resetSessionForTest();
    posts = [];
  });
  afterEach(() => vi.unstubAllGlobals());

  function show(state: string, canDecide: boolean) {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init: RequestInit) => {
        if (init.method === 'POST') {
          posts.push(String(url).replace(/^.*\/api\/v1/, ''));
          return Promise.resolve(jsonResponse(200, row('active')));
        }
        return Promise.resolve(jsonResponse(200, { data: [row(state)], page: 1, pageSize: 10, total: 1, totalPages: 1, canDecide }));
      }),
    );
    render(
      <I18nextProvider i18n={i18n}>
        <TestProviders>
          <SupportAccessCard companyId={COMPANY} />
        </TestProviders>
      </I18nextProvider>,
    );
    return userEvent.setup();
  }

  it('says who is asking and why, and allows only after a second yes', async () => {
    const user = show('requested', true);
    expect(await screen.findByText('Meera from support asks to look at your books')).toBeInTheDocument();
    expect(screen.getByText(/GST total looks wrong/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Allow for 24 hours' }));
    expect(posts).toEqual([]);
    const dialog = (await screen.findByText('Let Meera read your books?')).closest<HTMLElement>('[role="alertdialog"], [role="dialog"]')!;
    await user.click(within(dialog).getByRole('button', { name: 'Allow for 24 hours' }));
    await waitFor(() => expect(posts).toEqual([`/companies/${COMPANY}/support-access/${ACCESS}/approve`]));
  });

  it('ends an open window at once', async () => {
    const user = show('active', true);
    await user.click(await screen.findByRole('button', { name: 'End access now' }));
    await waitFor(() => expect(posts).toEqual([`/companies/${COMPANY}/support-access/${ACCESS}/end`]));
  });

  it('gives no buttons to someone who cannot decide', async () => {
    show('requested', false);
    expect(await screen.findByText('Someone who manages users at this company can answer.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
