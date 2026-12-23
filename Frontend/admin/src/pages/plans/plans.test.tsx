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
import { GivePlanDialog } from './CustomersPage.js';
import { CustomersPage, MyPlanPage, PlanEditorPage, PlanListPage } from './index.js';
import { BillFacts, billStatus } from '../../entities/billing/index.js';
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
  taxLabel: null, taxRate: null, taxAmount: '0.00', total: '1100.00', creditApplied: '0.00', payable: '1100.00', currency: 'INR', paidOn: null, paidVia: null, paymentReference: null, voidReason: null, seller: { name: null, address: null, taxId: null },
};

const myBilling = (subscription: unknown) => ({ subscription, managedByPartner: null, offers: [], pickStarts: 'payment', paymentInstructions: null, onlinePayment: 'off' });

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
  // jsdom has no pointer capture; the select box asks for it.
  Element.prototype.hasPointerCapture = () => false;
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

describe('PlanListPage', () => {
  it('lists plans with their price for platform staff, and offers "New plan" only to someone who may create one', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(200, { items: [plan] })));
    signIn('platform', ['plans.view']);
    show(<PlanListPage />);
    expect((await screen.findAllByText(/per client a month/))[0]).toHaveTextContent(/1,000\.00 a month \+ .*50\.00 per client a month/);
    expect(screen.queryByRole('link', { name: 'New plan' })).not.toBeInTheDocument();
  });

  it('shows a partner the plans it sells, and what it pays on a separate page', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(200, { items: [{ ...plan, name: 'Shop plan', audience: 'company' }] })));
    signIn('partner', ['plans.view']);
    show(<PlanListPage />);
    expect((await screen.findAllByText('Shop plan')).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'What we pay' })).toHaveAttribute('href', '/plans/mine');
  });

  it('shows a refusal, not an empty list, without the permission', async () => {
    signIn('platform', []);
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(200, { items: [] })));
    show(<PlanListPage />);
    expect(await screen.findByText("You can't open plans and billing")).toBeInTheDocument();
  });
});

describe('MyPlanPage', () => {
  it("shows a partner its own plan, and refuses platform staff", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(200, myBilling(null))));
    signIn('partner', ['plans.view']);
    show(<MyPlanPage />);
    expect(await screen.findByText('You have no plan yet')).toBeInTheDocument();
    signIn('platform', ['plans.view']);
    show(<MyPlanPage />);
    expect((await screen.findAllByText("You can't open plans and billing")).length).toBeGreaterThan(0);
  });
});

describe('Giving clients a plan (partner)', () => {
  it('sends every ticked client in one request', async () => {
    const user = userEvent.setup();
    signIn('partner', ['plans.view', 'plans.edit']);
    fetchMock.mockImplementation((url: string, init?: RequestInit) =>
      Promise.resolve(
        init?.method === 'POST'
          ? jsonResponse(201, { created: 2 })
          : String(url).includes('/candidates')
            ? jsonResponse(200, { items: [{ type: 'company', id: id(51), name: 'Asha Stores' }, { type: 'company', id: id(52), name: 'Bala Traders' }], total: 2 })
            : String(url).includes('/admin/plans')
              ? jsonResponse(200, { items: [{ ...plan, name: 'Shop plan', audience: 'company', status: 'active', trialDays: 0 }] })
              : jsonResponse(200, { data: [], page: 1, pageSize: 50, total: 0, totalPages: 0 }),
      ),
    );
    show(<CustomersPage />);
    await user.click((await screen.findAllByRole('button', { name: 'Give a plan' }))[0]!);
    const dialog = await screen.findByRole('dialog');
    await user.click(await within(dialog).findByLabelText(/Select all shown/));
    expect(within(dialog).getByText('2 clients selected')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Give a plan' }));
    expect(posts()).toHaveLength(0);
    await user.click(within(dialog).getByRole('combobox'));
    await user.click(await screen.findByRole('option', { name: /Shop plan/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Give a plan' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(String(posts()[0]?.[0])).toContain('/admin/subscriptions/bulk');
    expect(bodyOf(posts()[0])).toEqual({ subjectIds: [id(51), id(52)], planId: plan.id, start: 'bill_now' });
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

describe('PlanEditorPage for a partner', () => {
  it("sells to companies only, and holds back features its own plan lacks", async () => {
    const user = userEvent.setup();
    signIn('partner', ['plans.view', 'plans.create']);
    const subscription = {
      id: id(3), subject: bill.subject, plan: { id: plan.id, name: 'Firm', billingCycle: 'month' }, nextPlan: null, state: 'active', cancelled: false, readOnly: false, trialEndsAt: null,
      currentPeriodStart: '2026-12-01', currentPeriodEnd: '2026-12-31', readOnlyFrom: null, amountDue: '0.00', version: 1, createdAt: '2026-12-01T00:00:00.000Z', usage: [], features: ['feature.sales'], invoices: [],
    };
    fetchMock.mockImplementation((_url: string, init?: RequestInit) => Promise.resolve(init?.method === 'POST' ? jsonResponse(201, plan) : jsonResponse(200, myBilling(subscription))));
    show(
      <Routes>
        <Route path="/plans/new" element={<PlanEditorPage />} />
        <Route path="/plans/:planId" element={<p>saved plan</p>} />
      </Routes>,
      '/plans/new',
    );
    expect((await screen.findAllByText('Not in your plan')).length).toBeGreaterThan(0);
    expect(screen.queryByLabelText(/Price per client company/)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Name/), 'Shop');
    await user.type(screen.getByLabelText(/Short code/), 'shop');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    expect(await screen.findByText('saved plan')).toBeInTheDocument();
    expect(bodyOf(posts()[0])).toMatchObject({ audience: 'company', features: ['feature.sales'] });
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

describe('Money off from a referral', () => {
  it('shows what is left to pay on the bill', () => {
    show(<BillFacts bill={{ ...bill, creditApplied: '500.00', payable: '600.00' }} />);
    expect(screen.getByText('Total after money off').nextSibling).toHaveTextContent('600.00');
    expect(screen.getByText('Referral money off').nextSibling).toHaveTextContent('500.00');
  });

  it('sends the code with a new plan, and stops a wrong one', async () => {
    const user = userEvent.setup();
    signIn('platform', ['plans.view', 'plans.edit']);
    fetchMock.mockImplementation((url: string, init?: RequestInit) =>
      Promise.resolve(
        init?.method === 'POST'
          ? jsonResponse(500, {})
          : String(url).includes('/candidates')
            ? jsonResponse(200, { items: [{ type: 'partner', id: id(61), name: 'New Firm' }], total: 1 })
            : jsonResponse(200, { items: [{ ...plan, status: 'active' }] }),
      ),
    );
    show(<GivePlanDialog onClose={() => undefined} />);
    const dialog = await screen.findByRole('dialog');
    const [customer, planBox] = within(dialog).getAllByRole('combobox');
    await user.click(customer!);
    await user.click(await screen.findByRole('option', { name: 'New Firm' }));
    await waitFor(() => expect(planBox).toBeEnabled());
    await user.click(planBox!);
    await user.click(await screen.findByRole('option', { name: /Firm/ }));
    await user.type(within(dialog).getByLabelText(/Referral code/), 'abc');
    await user.click(within(dialog).getByRole('button', { name: 'Give a plan' }));
    expect(within(dialog).getByText('A code has 8 letters and numbers.')).toBeInTheDocument();
    expect(posts()).toHaveLength(0);
    await user.clear(within(dialog).getByLabelText(/Referral code/));
    await user.type(within(dialog).getByLabelText(/Referral code/), 'abcd-2345');
    await user.click(within(dialog).getByRole('button', { name: 'Give a plan' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(bodyOf(posts()[0])).toEqual({ subjectType: 'partner', subjectId: id(61), planId: plan.id, start: 'trial', referralCode: 'ABCD2345' });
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
