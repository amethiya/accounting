import type { ReferralOverview } from '@books/shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Suspense } from 'react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { SettingsReferPage } from './SettingsReferPage.js';
import { i18n, initI18n } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { TestProviders } from '../../shared/testing/renderTestUtils.js';
import { jsonResponse, resetSessionForTest, TEST_USER } from '../../shared/testing/sessionTestUtils.js';
import { TEST_BRAND } from '../../shared/testing/testBrand.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const COMPANY = id(1);
const overview: ReferralOverview = {
  available: true, code: 'ABCD2345', link: 'https://site.test/contact?ref=ABCD2345', referrerReward: '500.00', friendReward: '400.00', balance: '300.00', earnedTotal: '500.00', usedTotal: '200.00',
  friends: [
    { id: id(5), name: 'Sha•••', status: 'earned', reward: '500.00', joinedOn: '2026-12-01' },
    { id: id(6), name: 'Bal•••', status: 'joined', reward: '500.00', joinedOn: '2026-12-10' },
  ],
  canUseCode: false,
};

let fetchMock: ReturnType<typeof vi.fn>;
const posts = () => fetchMock.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === 'POST');
function show(body: ReferralOverview, permissions = ['settings.view', 'settings.edit']) {
  fetchMock.mockImplementation((_url: string, init?: RequestInit) => Promise.resolve(jsonResponse(200, init?.method === 'POST' ? { ...body, canUseCode: false } : body)));
  useSessionStore.setState({ permissions });
  render(
    <I18nextProvider i18n={i18n}>
      <TestProviders>
        <MemoryRouter>
          <Suspense fallback="loading">
            <SettingsReferPage />
          </Suspense>
        </MemoryRouter>
      </TestProviders>
    </I18nextProvider>,
  );
}

describe('SettingsReferPage', () => {
  beforeAll(() => initI18n({ brand: TEST_BRAND }));
  beforeEach(() => {
    resetSessionForTest();
    useSessionStore.setState({ status: 'authenticated', accessToken: 'token', user: TEST_USER, activeCompanyId: COMPANY, actingContext: { kind: 'company', companyId: COMPANY }, via: { scopeType: 'company', name: 'Acme' } as never });
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('shows the code, what each side gets, the money off and who joined', async () => {
    show(overview);
    expect(await screen.findByText('ABCD2345')).toBeInTheDocument();
    expect(screen.getByText(/They get .*400\.00 off/)).toBeInTheDocument();
    expect(screen.getByText(/You get .*500\.00 off/)).toBeInTheDocument();
    expect(screen.getByText('Ready to use').parentElement?.parentElement).toHaveTextContent('300.00');
    expect(screen.getByText(/You got .*500\.00/)).toBeInTheDocument();
    expect(screen.getByText('Waiting for first payment')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Referral code/)).not.toBeInTheDocument();
  });

  it('puts the code and the link in the WhatsApp message', async () => {
    show(overview);
    const href = (await screen.findByRole('link', { name: 'Share on WhatsApp' })).getAttribute('href')!;
    const text = new URL(href).searchParams.get('text')!;
    expect(text).toContain('ABCD2345');
    expect(text).toContain(overview.link!);
    expect(text).not.toContain('{{');
  });

  it('shares the code alone while there is no website address', async () => {
    show({ ...overview, link: null });
    expect(await screen.findByRole('button', { name: 'Copy code' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copy link' })).not.toBeInTheDocument();
  });

  it("lets a new customer enter somebody's code, and stops one that cannot be right", async () => {
    const user = userEvent.setup();
    show({ ...overview, friends: [], canUseCode: true });
    await user.type(await screen.findByLabelText(/Referral code/), 'abc');
    await user.click(screen.getByRole('button', { name: 'Use code' }));
    expect(screen.getByText('A code has 8 letters and numbers.')).toBeInTheDocument();
    expect(posts()).toHaveLength(0);

    await user.clear(screen.getByLabelText(/Referral code/));
    await user.type(screen.getByLabelText(/Referral code/), 'wxyz 6789');
    await user.click(screen.getByRole('button', { name: 'Use code' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(String(posts()[0]?.[0])).toContain('/billing/referral/use-code');
    expect(JSON.parse((posts()[0]?.[1] as RequestInit).body as string)).toEqual({ code: 'WXYZ6789' });
    await waitFor(() => expect(screen.queryByLabelText(/Referral code/)).not.toBeInTheDocument());
  });

  it('offers no code box to someone who may only look', async () => {
    show({ ...overview, canUseCode: true }, ['settings.view']);
    expect(await screen.findByText('ABCD2345')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Referral code/)).not.toBeInTheDocument();
  });

  it('keeps the money off in sight after the offer ends', async () => {
    show({ ...overview, available: false, code: null, link: null });
    expect(await screen.findByText(/The offer is not running now/)).toBeInTheDocument();
    expect(screen.getByText('Ready to use')).toBeInTheDocument();
    expect(screen.queryByText('Your code')).not.toBeInTheDocument();
  });

  it('says plainly when it is not open to this customer', async () => {
    show({ ...overview, available: false, code: null, link: null, friends: [], balance: '0.00', earnedTotal: '0.00', usedTotal: '0.00' });
    expect(await screen.findByText('Refer and earn is not open to you right now')).toBeInTheDocument();
  });

  it("neither asks for nor shows it to the accountant working in the client's books", async () => {
    useSessionStore.setState({ via: { scopeType: 'ca_firm', name: 'Sharma & Co' } as never });
    show(overview);
    expect(await screen.findByText('Only the client can see this page')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
