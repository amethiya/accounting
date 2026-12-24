import type { ReferralListResponse, ReferralOverview, ReferralSettingsView } from '@books/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Suspense } from 'react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ReferPage } from './index.js';
import { i18n, initI18n } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { TestProviders } from '../../shared/testing/renderTestUtils.js';
import { jsonResponse, resetSessionForTest } from '../../shared/testing/sessionTestUtils.js';
import { TEST_BRAND } from '../../shared/testing/testBrand.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const settings: ReferralSettingsView = { enabled: false, referrerReward: '500.00', friendReward: '500.00', version: 3 };
const list: ReferralListResponse = {
  data: [
    { id: id(1), code: 'ABCD2345', referrer: { type: 'company', id: id(2), name: 'Asha Stores' }, friend: { type: 'partner', id: id(3), name: 'Bala & Co' }, status: 'joined', referrerReward: '500.00', friendReward: '500.00', joinedOn: '2026-12-01', earnedOn: null, declineReason: null },
    { id: id(4), code: 'ABCD2345', referrer: { type: 'company', id: id(2), name: 'Asha Stores' }, friend: { type: 'company', id: id(5), name: 'Chitra Foods' }, status: 'earned', referrerReward: '500.00', friendReward: '500.00', joinedOn: '2026-11-01', earnedOn: '2026-11-08', declineReason: null },
  ],
  page: 1, pageSize: 50, total: 2, totalPages: 1, totals: { joined: 7, earned: 4, given: '3500.00', used: '1200.00' },
};
const mine: ReferralOverview = { available: true, code: 'WXYZ6789', link: null, referrerReward: '500.00', friendReward: '500.00', balance: '0.00', earnedTotal: '0.00', usedTotal: '0.00', friends: [], canUseCode: false };

let fetchMock: ReturnType<typeof vi.fn>;
const writes = () => fetchMock.mock.calls.filter(([, init]) => ['POST', 'PUT'].includes((init as RequestInit | undefined)?.method ?? 'GET'));
const bodyOf = (call: unknown[] | undefined) => JSON.parse((call?.[1] as RequestInit).body as string) as Record<string, unknown>;

function show(scopeType: 'platform' | 'partner', permissions: string[]) {
  useSessionStore.setState({ status: 'authenticated', accessToken: 'token', permissions, defaultScope: { scopeType, scopeId: scopeType === 'platform' ? null : id(9) } as never });
  render(
    <I18nextProvider i18n={i18n}>
      <TestProviders>
        <MemoryRouter>
          <Suspense fallback="loading">
            <ReferPage />
          </Suspense>
        </MemoryRouter>
      </TestProviders>
    </I18nextProvider>,
  );
}

beforeAll(async () => {
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.scrollIntoView = () => undefined;
  await initI18n({ brand: TEST_BRAND });
});
beforeEach(() => {
  resetSessionForTest();
  fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const path = String(url);
    if (path.includes('/partner/billing/referral')) return Promise.resolve(jsonResponse(200, mine));
    if (path.includes('/decline')) return Promise.resolve(jsonResponse(200, { ...list.data[0], status: 'declined', declineReason: 'Same owner' }));
    if (path.includes('/referrals/settings')) return Promise.resolve(jsonResponse(200, init?.method === 'PUT' ? { ...settings, enabled: true, version: 4 } : settings));
    return Promise.resolve(jsonResponse(200, list));
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('ReferPage for platform staff', () => {
  it('turns the offer on with the amounts typed, commas included', async () => {
    const user = userEvent.setup();
    show('platform', ['plans.view', 'plans.approve']);
    expect(await screen.findByText(/The offer is off/)).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox'));
    const reward = screen.getByLabelText(/The one who shares gets/);
    await user.clear(reward);
    await user.type(reward, '1,000');
    await user.click(screen.getByRole('button', { name: 'Save rules' }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(bodyOf(writes()[0])).toEqual({ enabled: true, referrerReward: '1000', friendReward: '500.00', version: 3 });
    expect(await screen.findByText('The offer is running')).toBeInTheDocument();
  });

  it('stops amounts that cannot be right', async () => {
    const user = userEvent.setup();
    show('platform', ['plans.view', 'plans.approve']);
    const reward = await screen.findByLabelText(/The one who shares gets/);
    await user.click(screen.getByRole('checkbox'));
    await user.clear(reward);
    await user.type(reward, '0');
    await user.click(screen.getByRole('button', { name: 'Save rules' }));
    expect(screen.getByText('Enter an amount above 0.')).toBeInTheDocument();
    await user.clear(screen.getByLabelText(/The new customer gets/));
    await user.type(screen.getByLabelText(/The new customer gets/), 'lots');
    expect(screen.getByText(/Enter an amount from 0 to 1,00,000/)).toBeInTheDocument();
    expect(writes()).toHaveLength(0);
  });

  it('lists referrals with what the offer cost, and declines only a waiting one, with a reason', async () => {
    const user = userEvent.setup();
    show('platform', ['plans.view', 'plans.approve']);
    expect((await screen.findAllByText('Bala & Co')).length).toBeGreaterThan(0);
    expect(screen.getByText('Money off given').parentElement?.parentElement).toHaveTextContent('3,500.00');
    const row = screen.getAllByText('Chitra Foods')[0]!.closest('tr');
    if (row) expect(within(row).queryByRole('button', { name: 'Decline' })).not.toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: 'Decline' })[0]!);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Asha Stores gets nothing for bringing in Bala & Co/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Decline' }));
    expect(within(dialog).getByText(/at least 3 letters/)).toBeInTheDocument();
    expect(writes()).toHaveLength(0);
    await user.type(within(dialog).getByLabelText(/Reason/), 'Same owner');
    await user.click(within(dialog).getByRole('button', { name: 'Decline' }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(String(writes()[0]?.[0])).toContain(`/admin/referrals/${id(1)}/decline`);
    expect(bodyOf(writes()[0])).toEqual({ reason: 'Same owner' });
  });

  it('changes nothing for someone who may only look', async () => {
    show('platform', ['plans.view']);
    expect((await screen.findAllByText('Bala & Co')).length).toBeGreaterThan(0);
    expect(await screen.findByRole('checkbox')).toBeDisabled();
    for (const name of ['Save rules', 'Decline']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
  });
});

describe('ReferPage for an accounting firm', () => {
  it('shows its own code and never asks for the rules or the list', async () => {
    show('partner', ['plans.view', 'plans.edit']);
    expect(await screen.findByText('WXYZ6789')).toBeInTheDocument();
    expect(fetchMock.mock.calls.every(([url]) => !String(url).includes('/admin/referrals'))).toBe(true);
    expect(screen.queryByText('Rules')).not.toBeInTheDocument();
  });
});
