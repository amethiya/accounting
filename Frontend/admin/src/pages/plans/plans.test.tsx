import type { BillingInvoiceView, PlanView } from '@books/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Suspense } from 'react';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { actionsFor } from './actionsFor.js';
import { BillActions } from './BillActions.js';
import { PlanEditorPage, PlansPage } from './index.js';
import { billStatus } from '../../entities/billing/index.js';
import { i18n, initI18n } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { TestProviders } from '../../shared/testing/renderTestUtils.js';
import { jsonResponse, resetSessionForTest } from '../../shared/testing/sessionTestUtils.js';
import { TEST_BRAND } from '../../shared/testing/testBrand.js';

/** T-2201..T-2204: the seller's screens. */
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const plan: PlanView = {
  id: id(1), ownerType: 'platform', ownerId: null, code: 'firm', name: 'Firm', description: null, audience: 'partner', billingCycle: 'month', basePrice: '1000.00', pricePerClient: '50.00', currency: 'INR',
  trialDays: 14, isPublic: true, sortOrder: 10, status: 'draft', features: ['feature.sales'], limits: [], subscriberCount: 0, version: 1, updatedAt: '2026-12-01T00:00:00.000Z',
};
const bill: BillingInvoiceView = {
  id: id(30), number: 'SUB-000007', subscriptionId: id(3), subject: { type: 'partner', id: id(2), name: 'Sharma & Co' }, planName: 'Firm', billingCycle: 'month', kind: 'period', status: 'open',
  issuedOn: '2026-12-01', dueOn: '2999-12-08', periodStart: '2026-12-01', periodEnd: '2026-12-31', basePrice: '1000.00', pricePerClient: '50.00', clientCount: 2, subtotal: '1100.00',
  taxLabel: null, taxRate: null, taxAmount: '0.00', total: '1100.00', currency: 'INR', paidOn: null, paidVia: null, paymentReference: null, voidReason: null, seller: { name: null, address: null, taxId: null },
};

let fetchMock: ReturnType<typeof vi.fn>;
const posts = () => fetchMock.mock.calls.filter(([, init]) => ['POST', 'PUT'].includes((init as RequestInit | undefined)?.method ?? 'GET'));
const bodyOf = (call: unknown[] | undefined) => JSON.parse((call?.[1] as RequestInit).body as string) as Record<string, unknown>;

function signIn(scopeType: 'platform' | 'partner', permissions: string[]) {
  useSessionStore.setState({ status: 'authenticated', accessToken: 'token', permissions, defaultScope: { scopeType, scopeId: scopeType === 'platform' ? null : id(2) } as never });
}
function show(node: ReactNode, at = '/') {
  render(
    <I18nextProvider i18n={i18n}>
      <TestProviders>
        <MemoryRouter initialEntries={[at]}>
          <Suspense fallback="loading">{node}</Suspense>
        </MemoryRouter>
      </TestProviders>
    </I18nextProvider>,
  );
}

beforeAll(async () => {
  // jsdom has no scrollIntoView; the tab bar calls it.
  Element.prototype.scrollIntoView = () => undefined;
  await initI18n({ brand: TEST_BRAND });
});
beforeEach(() => {
  resetSessionForTest();
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('PlansPage', () => {
  it('lists plans with their price for platform staff, and offers "New plan" only to someone who may create one', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(200, { items: [plan] })));
    signIn('platform', ['plans.view']);
    show(<PlansPage />);
    expect((await screen.findAllByText(/per client a month/))[0]).toHaveTextContent(/1,000\.00 a month \+ .*50\.00 per client a month/);
    expect(screen.queryByRole('link', { name: 'New plan' })).not.toBeInTheDocument();
  });

  it('shows a partner its own plan instead, and never asks for the seller list', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(200, { subscription: null, managedByPartner: null, offers: [], pickStarts: 'payment', paymentInstructions: null, onlinePayment: 'off' })));
    signIn('partner', ['plans.view']);
    show(<PlansPage />);
    expect(await screen.findByText('You have no plan yet')).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => String(url)).every((url) => url.includes('/partner/billing/overview'))).toBe(true);
  });

  it('shows a refusal, not an empty list, without the permission', async () => {
    signIn('platform', []);
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(200, { items: [] })));
    show(<PlansPage />);
    expect(await screen.findByText("You can't open plans and billing")).toBeInTheDocument();
  });
});

describe('PlanEditorPage', () => {
  const editor = (
    <Routes>
      <Route path="/plans/new" element={<PlanEditorPage />} />
      <Route path="/plans/:planId" element={<p>saved plan</p>} />
    </Routes>
  );

  it('stops wrong prices and codes before anything is sent', async () => {
    const user = userEvent.setup();
    signIn('platform', ['plans.view', 'plans.create']);
    show(editor, '/plans/new');
    await user.clear(await screen.findByLabelText(/Fixed price/));
    await user.type(screen.getByLabelText(/Fixed price/), '12.345');
    await user.type(screen.getByLabelText(/Short code/), 'Bad Code');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    expect(screen.getByText('Enter a name.')).toBeInTheDocument();
    expect(screen.getByText(/Enter an amount such as/)).toBeInTheDocument();
    expect(screen.getByText(/Use 2 to 40 small letters/)).toBeInTheDocument();
    expect(posts()).toHaveLength(0);
  });

  it('sends prices as text and leaves an empty limit out', async () => {
    const user = userEvent.setup();
    signIn('platform', ['plans.view', 'plans.create']);
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(201, plan)));
    show(editor, '/plans/new');
    await user.type(await screen.findByLabelText(/^Name/), 'Firm');
    await user.type(screen.getByLabelText(/Short code/), 'firm');
    await user.clear(screen.getByLabelText(/Price per client company/));
    await user.type(screen.getByLabelText(/Price per client company/), '50.10');
    await user.type(screen.getByLabelText(/Client companies/), '25');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    expect(await screen.findByText('saved plan')).toBeInTheDocument();
    expect(bodyOf(posts()[0])).toMatchObject({ code: 'firm', audience: 'partner', basePrice: '0', pricePerClient: '50.10', limits: [{ key: 'limit.companies', value: 25 }] });
  });
});

describe('BillActions', () => {
  it('needs a reference before a bill is marked as paid', async () => {
    const user = userEvent.setup();
    signIn('platform', ['plans.approve']);
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(200, { ...bill, status: 'paid' })));
    show(<BillActions bill={bill} />);
    await user.click(await screen.findByRole('button', { name: 'Mark as paid' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Mark as paid' }));
    expect(within(dialog).getByText('Enter a reference.')).toBeInTheDocument();
    expect(posts()).toHaveLength(0);

    await user.type(within(dialog).getByLabelText(/Reference/), 'UTR 123');
    await user.click(within(dialog).getByRole('button', { name: 'Mark as paid' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(String(posts()[0]?.[0])).toContain(`/admin/billing/invoices/${bill.id}/mark-paid`);
    expect(bodyOf(posts()[0])).toMatchObject({ reference: 'UTR 123' });
  });

  it('shows no buttons on a paid bill, or to someone who may not approve', () => {
    signIn('platform', ['plans.approve']);
    show(<BillActions bill={{ ...bill, status: 'paid' }} />);
    signIn('platform', ['plans.view']);
    show(<BillActions bill={bill} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('rules', () => {
  it('offers only the actions the server allows in each state', () => {
    const of = (state: Parameters<typeof actionsFor>[0]['state']) => actionsFor({ state, cancelled: state === 'cancelled' });
    expect(of('trialing')).toEqual({ simple: ['activate', 'cancel', 'end'], changePlan: true, extend: true });
    expect(of('active')).toEqual({ simple: ['cancel', 'end'], changePlan: true, extend: false });
    // Cancelled first, then stopped over an unpaid bill: the server refuses a second cancel and a change of plan.
    expect(actionsFor({ state: 'suspended', cancelled: true })).toEqual({ simple: ['end'], changePlan: false, extend: false });
    expect(of('cancelled')).toEqual({ simple: ['resume', 'end'], changePlan: false, extend: false });
  });

  it('calls an open bill overdue only after its due date', () => {
    expect(billStatus({ status: 'open', dueOn: '2000-01-01' })).toBe('overdue');
    expect(billStatus({ status: 'open', dueOn: '2999-01-01' })).toBe('open');
    expect(billStatus({ status: 'paid', dueOn: '2000-01-01' })).toBe('paid');
  });
});
