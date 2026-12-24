import type { BillingInvoiceView, BillingOverview, PlanOffer, SubscriptionDetail } from '@books/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Suspense } from 'react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { SettingsBillingPage } from './SettingsBillingPage.js';
import { i18n, initI18n } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { TestProviders } from '../../shared/testing/renderTestUtils.js';
import { jsonResponse, resetSessionForTest, TEST_USER } from '../../shared/testing/sessionTestUtils.js';
import { TEST_BRAND } from '../../shared/testing/testBrand.js';

/** T-2203, T-2204: the customer's own plan page. */
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const COMPANY = id(1);
const offer: PlanOffer = {
  id: id(20), name: 'Growth', description: null, billingCycle: 'month', basePrice: '999.50', pricePerClient: '0.00', currency: 'INR',
  features: ['feature.sales'], limits: [{ key: 'limit.users', value: 5 }],
};
const bill: BillingInvoiceView = {
  id: id(30), number: 'SUB-000007', subscriptionId: id(3), subject: { type: 'company', id: COMPANY, name: 'Acme' }, planName: 'Solo', billingCycle: 'month', kind: 'period', status: 'open',
  issuedOn: '2026-12-01', dueOn: '2999-12-08', periodStart: '2026-12-01', periodEnd: '2026-12-31', basePrice: '500.00', pricePerClient: '0.00', clientCount: 0, subtotal: '500.00',
  taxLabel: null, taxRate: null, taxAmount: '0.00', total: '500.00', creditApplied: '0.00', payable: '500.00', currency: 'INR', paidOn: null, paidVia: null, paymentReference: null, voidReason: null, seller: { name: null, address: null, taxId: null },
};
const subscription: SubscriptionDetail = {
  id: id(3), subject: bill.subject, plan: { id: id(10), name: 'Solo', billingCycle: 'month' }, nextPlan: null, state: 'active', cancelled: false, readOnly: false, trialEndsAt: null,
  currentPeriodStart: '2026-12-01', currentPeriodEnd: '2026-12-31', readOnlyFrom: null, amountDue: '500.00', version: 4, createdAt: '2026-12-01T00:00:00.000Z',
  usage: [{ key: 'limit.users', used: 4, limit: 5, level: 'warning' }], features: ['feature.sales'], invoices: [bill],
};
const overview: BillingOverview = { subscription, managedByPartner: null, offers: [offer], pickStarts: 'renewal', paymentInstructions: 'UPI: books@bank', onlinePayment: 'off' };

let fetchMock: ReturnType<typeof vi.fn>;
function show(body: BillingOverview, permissions = ['settings.view', 'settings.edit']) {
  // A new Response each time: a body can be read only once.
  fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(200, body)));
  useSessionStore.setState({ permissions });
  render(
    <I18nextProvider i18n={i18n}>
      <TestProviders>
        <MemoryRouter>
          <Suspense fallback="loading">
            <SettingsBillingPage />
          </Suspense>
        </MemoryRouter>
      </TestProviders>
    </I18nextProvider>,
  );
}

describe('SettingsBillingPage', () => {
  beforeAll(() => initI18n({ brand: TEST_BRAND }));
  beforeEach(() => {
    resetSessionForTest();
    useSessionStore.setState({ status: 'authenticated', accessToken: 'token', user: TEST_USER, activeCompanyId: COMPANY, actingContext: { kind: 'company', companyId: COMPANY }, via: { scopeType: 'company', name: 'Acme' } as never });
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('shows the plan, what is used, the unpaid bill and how to pay it', async () => {
    show(overview);
    expect(await screen.findByText('SUB-000007')).toBeInTheDocument();
    expect(screen.getByText(/4 of 5/)).toHaveTextContent('Close to the limit');
    expect(screen.getByText('UPI: books@bank')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pay now' })).not.toBeInTheDocument();
  });

  it('offers the payment page only when online payment is on', async () => {
    show({ ...overview, onlinePayment: 'test' });
    expect(await screen.findByRole('button', { name: 'Pay now' })).toBeInTheDocument();
    expect(screen.getByText(/no real money moves/)).toBeInTheDocument();
  });

  it('asks first, then sends the picked plan with the version it saw', async () => {
    const user = userEvent.setup();
    show(overview);
    await user.click(await screen.findByRole('button', { name: 'Choose this plan' }));
    const dialog = await screen.findByRole('alertdialog').catch(() => screen.getByRole('dialog'));
    expect(within(dialog).getByText(/starts at the next renewal/)).toBeInTheDocument();
    expect(fetchMock.mock.calls.every(([, init]) => (init as RequestInit | undefined)?.method !== 'POST')).toBe(true);

    await user.click(within(dialog).getByRole('button', { name: 'Choose this plan' }));
    await waitFor(() => {
      const post = fetchMock.mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === 'POST');
      expect(String(post?.[0])).toContain('/billing/choose-plan');
      expect(JSON.parse((post?.[1] as RequestInit).body as string)).toEqual({ version: 4, planId: offer.id });
    });
  });

  it('is read-only without permission to edit settings', async () => {
    show({ ...overview, onlinePayment: 'test' }, ['settings.view']);
    expect(await screen.findByText('SUB-000007')).toBeInTheDocument();
    for (const name of ['Choose this plan', 'Pay now', 'Cancel plan']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
  });

  it('names the accountant who holds the plan, and shows no prices', async () => {
    show({ ...overview, subscription: null, offers: [], managedByPartner: 'Sharma & Co', paymentInstructions: null });
    expect(await screen.findByText('Your plan is managed by Sharma & Co')).toBeInTheDocument();
    expect(screen.queryByText('Plans you can choose')).not.toBeInTheDocument();
  });

  it('neither asks for nor shows the plan to the accountant working in the books', async () => {
    useSessionStore.setState({ via: { scopeType: 'ca_firm', name: 'Sharma & Co' } as never });
    show(overview);
    expect(await screen.findByText('Only the client can see this page')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('hides cancel and change on a cancelled plan that was stopped over an unpaid bill', async () => {
    show({ ...overview, subscription: { ...subscription, state: 'suspended', cancelled: true, readOnly: true } });
    expect(await screen.findByText('SUB-000007')).toBeInTheDocument();
    for (const name of ['Choose this plan', 'Cancel plan']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
  });

  it('asks only for what is left after referral money off', async () => {
    show({ ...overview, subscription: { ...subscription, invoices: [{ ...bill, creditApplied: '200.00', payable: '300.00' }] } });
    expect(await screen.findByText(/300\.00/)).toBeInTheDocument();
    expect(screen.getByText(/500\.00 less .*200\.00 for referrals/)).toBeInTheDocument();
  });

  it('says plainly when there is no plan at all', async () => {
    show({ ...overview, subscription: null, offers: [] });
    expect(await screen.findByText('You have no plan yet')).toBeInTheDocument();
  });
});
