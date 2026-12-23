import { USAGE_AREAS } from '@books/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { BusinessesPage, FirmPage, FirmsPage, UsagePage, UsersPage } from './index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { i18n, loadCopyForTest } from '../../shared/testing/i18nForTest.js';
import { jsonResponse, resetSessionForTest } from '../../shared/testing/sessionTestUtils.js';
import { TranslatedTestProviders } from '../../shared/testing/TranslatedTestProviders.js';
import { PlatformOverviewPage } from '../platform/PlatformOverviewPage.js';

const FIRM = '22222222-2222-4222-8222-222222222222';
const PARTNER = '33333333-3333-4333-8333-333333333333';
const SUB = '44444444-4444-4444-8444-444444444444';
const USER = '55555555-5555-4555-8555-555555555555';
const BUSINESS = '66666666-6666-4666-8666-666666666666';
const T = '2026-12-01T00:00:00.000Z';
const ALL = ['company.view', 'company.edit', 'company.create', 'users.view', 'users.edit', 'audit.view', 'plans.view', 'plans.edit'];
const VISIBLE = { plans: true, people: true, activity: true };

const page = (data: unknown[], over: object = {}) => ({ data, page: 1, pageSize: 25, total: data.length, totalPages: 1, ...over });
const firm = (over: object = {}) => ({
  id: FIRM, name: 'Sharma & Co', status: 'active', health: 'quiet', partner: { id: PARTNER, name: 'Sharma & Co', status: 'active' }, owner: { fullName: 'Asha Sharma', email: 'asha@test.local' },
  clientCount: 12, teamCount: 3, lastActiveOn: '2026-11-20', plan: { subscriptionId: SUB, planName: 'Gold', state: 'active' }, createdAt: T, ...over,
});
const detail = (over: object = {}) => ({ ...firm(), registrationNumber: null, visible: VISIBLE, usage: [{ area: 'gst', people: 2, changes: 9 }], pendingInvitations: 1, canChangeStatus: true, ...over });
const person = (over: object = {}) => ({
  id: USER, fullName: 'Ravi Kumar', email: 'ravi@test.local', phone: null, kind: 'accountant', state: 'locked', mfaEnabled: false, lastLoginAt: null, createdAt: T,
  places: [{ scopeType: 'ca_firm', scopeId: FIRM, name: 'Sharma & Co', roles: ['Accountant'] }], placeCount: 3, canManage: true, ...over,
});
const business = (over: object = {}) => ({ id: BUSINESS, name: 'Gupta Traders', city: 'Pune', firm: { id: FIRM, name: 'Sharma & Co' }, userCount: 2, plan: null, status: 'active', createdAt: T, ...over });
const areas = USAGE_AREAS.map((area) => ({ area, people: area === 'gst' ? 4 : 0, previousPeople: area === 'gst' ? 6 : 0, firms: 0, changes: area === 'gst' ? 30 : 0, failures: 0, corrections: 0, planBlocks: 0, slow: 0 }));
const usage = (over: object = {}) => ({
  days: 30, audience: 'accountant', activePeople: 4, previousActivePeople: 6, activeFirms: 2, totalFirms: 5, changes: 30, previousChanges: 10,
  trend: [{ from: '2026-12-01', people: 2, changes: 3 }, { from: '2026-12-02', people: 4, changes: 6 }], areas, hints: [{ kind: 'falling', area: 'gst', value: 33 }], since: '2026-11-01', ...over,
});

type Call = { method: string; path: string; body: unknown };
let calls: Call[];

function serve(answers: Record<string, unknown>) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit) => {
      const call = { method: init.method ?? 'GET', path: String(url).replace(/^.*\/api\/v1/, ''), body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined };
      calls.push(call);
      const key = Object.keys(answers).find((k) => `${call.method} ${call.path}`.startsWith(k));
      return Promise.resolve(key === undefined ? jsonResponse(404, { error: { code: 'NOT_FOUND', message: 'nothing here' } }) : jsonResponse(200, answers[key]));
    }),
  );
}

function signInAs(scopeType: 'platform' | 'partner', permissions: string[] = ALL) {
  resetSessionForTest();
  useSessionStore.setState({ status: 'authenticated', accessToken: 'token', permissions, defaultScope: { scopeType, scopeId: scopeType === 'partner' ? PARTNER : null } });
}

function Where() {
  const { pathname, search } = useLocation();
  return <output data-testid="where">{pathname + search}</output>;
}

function show(at: string) {
  render(
      <TranslatedTestProviders>
        <MemoryRouter initialEntries={[at]}>
          <Routes>
            <Route path="/" element={<PlatformOverviewPage />} />
            <Route path="/firms" element={<FirmsPage />} />
            <Route path="/firms/:firmId" element={<FirmPage />} />
            <Route path="/businesses" element={<BusinessesPage />} />
            <Route path="/users" element={<UsersPage />} />
            <Route path="/usage" element={<UsagePage />} />
          </Routes>
          <Where />
        </MemoryRouter>
      </TranslatedTestProviders>,
  );
  return userEvent.setup();
}
const asked = (start: string) => calls.filter((c) => c.path.startsWith(start)).map((c) => c.path);
const confirmDialog = () => screen.findByRole('alertdialog').catch(() => screen.findByRole('dialog'));

beforeAll(() => loadCopyForTest('ui', 'customers', 'plans', 'partners', 'dashboard', 'shell', 'common', 'errors', 'validation'));
beforeEach(() => {
  calls = [];
});
afterEach(() => vi.unstubAllGlobals());

describe('who may open the pages', () => {
  it.each(['/firms', `/firms/${FIRM}`, '/businesses', '/users', '/usage'])('%s asks the server nothing for a partner', (at) => {
    signInAs('partner');
    serve({});
    show(at);
    expect(screen.getByText('You cannot open this page')).toBeInTheDocument();
    expect(calls).toEqual([]);
  });

  it('keeps usage from platform people who may not see activity', () => {
    signInAs('platform', ['company.view']);
    serve({});
    show('/usage');
    expect(screen.getByText('You cannot open this page')).toBeInTheDocument();
    expect(calls).toEqual([]);
  });
});

describe('accounting firms', () => {
  it('starts with the filter in the address, and opens a firm from its row', async () => {
    signInAs('platform');
    serve({ 'GET /admin/firms?': { ...page([firm()]), visible: VISIBLE }, [`GET /admin/firms/${FIRM}`]: detail(), 'GET /admin/partners': { ...page([]), canOnboard: false }, 'GET /admin/': page([]) });
    const user = show('/firms?health=quiet');
    await user.click(await screen.findByText('Sharma & Co'));
    expect(asked('/admin/firms?')[0]).toContain('health=quiet');
    expect(screen.queryByRole('link', { name: 'Add a firm' })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(`/firms/${FIRM}`));
  });

  it('leaves out plan and use when this person may not see them', async () => {
    signInAs('platform', ['company.view']);
    serve({ 'GET /admin/firms?': { ...page([firm({ health: null, lastActiveOn: null, plan: null, owner: null })]), visible: { plans: false, people: false, activity: false } } });
    show('/firms');
    await screen.findByText('Sharma & Co');
    expect(screen.queryByText('Plan')).not.toBeInTheDocument();
    expect(screen.queryByText('Last used')).not.toBeInTheDocument();
    expect(screen.queryByText('Quiet')).not.toBeInTheDocument();
  });

  it('stops a firm only after asking', async () => {
    signInAs('platform');
    serve({ [`GET /admin/firms/${FIRM}`]: detail(), [`PATCH /ca-firms/${FIRM}`]: {}, 'GET /admin/users': page([person()]), 'GET /admin/businesses': { ...page([business()]), visible: VISIBLE } });
    const user = show(`/firms/${FIRM}`);
    await user.click(await screen.findByRole('button', { name: 'Stop this firm' }));
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
    await user.click(within(await confirmDialog()).getByRole('button', { name: 'Stop this firm' }));
    await waitFor(() => expect(calls).toContainEqual({ method: 'PATCH', path: `/ca-firms/${FIRM}`, body: { status: 'suspended' } }));
    expect(asked('/admin/users')[0]).toContain(`firmId=${FIRM}`);
    expect(asked('/admin/businesses')[0]).toContain(`firmId=${FIRM}`);
  });

  it('says so when the firm does not exist', async () => {
    signInAs('platform');
    serve({});
    show(`/firms/${FIRM}`);
    expect(await screen.findByText('This firm was not found')).toBeInTheDocument();
  });
});

describe('businesses', () => {
  it('can list only those without an accountant', async () => {
    signInAs('platform');
    serve({ 'GET /admin/businesses': { ...page([business(), business({ id: USER, name: 'Lone Shop', firm: null })]), visible: VISIBLE } });
    const user = show('/businesses');
    expect(await screen.findByRole('link', { name: 'Sharma & Co' })).toHaveAttribute('href', `/firms/${FIRM}`);
    await user.click(screen.getByRole('radio', { name: 'Without an accountant' }));
    await waitFor(() => expect(asked('/admin/businesses').at(-1)).toContain('firmId=none'));
  });
});

describe('all users', () => {
  it('unlocks a locked person, and shows the new state', async () => {
    signInAs('platform');
    serve({ [`POST /admin/users/${USER}/unlock`]: person({ state: 'active' }), 'GET /admin/users': page([person()]) });
    const user = show('/users?state=locked');
    expect(await screen.findByText(/Sharma & Co and 2 more/)).toBeInTheDocument();
    expect(asked('/admin/users')[0]).toContain('state=locked');
    await user.click(screen.getByText('Ravi Kumar'));
    await user.click(await screen.findByRole('button', { name: 'Unlock' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Unlock' })).not.toBeInTheDocument());
    expect(within(screen.getByRole('dialog')).getByText('Active')).toBeInTheDocument();
  });

  it('asks before stopping a sign-in', async () => {
    signInAs('platform');
    serve({ [`POST /admin/users/${USER}/suspend`]: person({ state: 'suspended' }), 'GET /admin/users': page([person({ state: 'active' })]) });
    const user = show('/users');
    await user.click(await screen.findByText('Ravi Kumar'));
    await user.click(await screen.findByRole('button', { name: 'Stop sign-in' }));
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    expect(await screen.findByText('Stop Ravi Kumar from signing in?')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Stop sign-in' }).at(-1)!);
    expect(await screen.findByRole('button', { name: 'Allow sign-in' })).toBeInTheDocument();
  });

  it('offers no buttons where the server says this person may not be managed', async () => {
    signInAs('platform');
    serve({ 'GET /admin/users': page([person({ canManage: false })]) });
    const user = show('/users');
    await user.click(await screen.findByText('Ravi Kumar'));
    await screen.findByRole('dialog');
    expect(screen.queryByRole('button', { name: 'Unlock' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Stop sign-in' })).not.toBeInTheDocument();
  });
});

describe('the lists on the shared table', () => {
  it('changes a filter only on Apply, keeps it in the address and starts again at page one', async () => {
    signInAs('platform');
    serve({ 'GET /admin/users': page([person()], { total: 60, totalPages: 3 }) });
    const user = show('/users');
    await user.click(await screen.findByRole('button', { name: 'Next page' }));
    await waitFor(() => expect(asked('/admin/users').at(-1)).toContain('page=2'));
    await user.click(screen.getByRole('button', { name: 'Filters' }));
    await user.click(await screen.findByRole('combobox', { name: /Sign-in/ }));
    await user.click(await screen.findByRole('option', { name: 'Locked' }));
    expect(asked('/admin/users').at(-1)).not.toContain('state=');
    await user.click(screen.getByRole('button', { name: 'Apply filters' }));
    await waitFor(() => expect(asked('/admin/users').at(-1)).toMatch(/page=1&.*state=locked/));
    expect(screen.getByTestId('where')).toHaveTextContent('/users?state=locked');
  });

  it('keeps the search box when loading fails, and tries again', async () => {
    signInAs('platform');
    serve({});
    const user = show('/users');
    const again = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByPlaceholderText('Search by name, email or phone')).toBeInTheDocument();
    const before = calls.length;
    await user.click(again);
    await waitFor(() => expect(calls.length).toBeGreaterThan(before));
  });
});

describe('what people use', () => {
  it('says what to improve, what is used and what is not', async () => {
    signInAs('platform');
    serve({ 'GET /admin/usage': usage() });
    const user = show('/usage');
    expect(await screen.findByText('33% fewer people than in the period before')).toBeInTheDocument();
    expect(screen.getByText('2 of 5')).toBeInTheDocument();
    expect(screen.getByText('(2 fewer)', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('Payroll')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: '90 days' }));
    await waitFor(() => expect(asked('/admin/usage').at(-1)).toContain('days=90'));
    expect(screen.getByTestId('where')).toHaveTextContent('/usage?days=90');
  });

  it('explains an empty page before anything was counted', async () => {
    signInAs('platform');
    serve({ 'GET /admin/usage': usage({ since: null, hints: [], trend: [] }) });
    show('/usage');
    expect(await screen.findByText('Counting has only just started')).toBeInTheDocument();
  });

  it('has a name for every part of the app', () => {
    for (const area of USAGE_AREAS) expect(i18n.exists(`customers:areas.${area}`)).toBe(true);
  });
});

describe('home page', () => {
  const money = { currency: 'INR', monthlyRevenue: '7000.00', payingCustomers: 2, trials: 1, overdueAmount: '2000.00', overdueBills: 1, collectedThisMonth: '5000.00', receivedByMonth: [{ month: '2026-11', amount: '3000.00' }, { month: '2026-12', amount: '5000.00' }], byPlan: [{ planId: SUB, planName: 'Gold', customers: 2, monthlyRevenue: '7000.00' }] };

  it('links each thing that needs attention to the list that deals with it, and shows the money', async () => {
    signInAs('platform');
    serve({ 'GET /admin/home': { attention: [{ kind: 'bills_overdue', count: 1 }, { kind: 'firms_quiet', count: 3 }], money, busiestFirms: [{ id: FIRM, name: 'Shah and Co', changes: 1200 }] } });
    show('/');
    expect(await screen.findByRole('link', { name: '1 bill is overdue' })).toHaveAttribute('href', '/plans/bills?status=overdue');
    expect(screen.getByRole('link', { name: '3 accounting firms have gone quiet' })).toHaveAttribute('href', '/firms?health=quiet');
    expect(screen.getByText('₹7,000.00')).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: 'Dec 26' }).closest('tr')).toHaveTextContent('₹5,000.00');
    expect(screen.getByRole('link', { name: 'Shah and Co' })).toHaveAttribute('href', `/firms/${FIRM}`);
    expect(screen.getByText('1,200 saved')).toBeInTheDocument();
  });

  it('shows no money to those the server gives none, and asks nothing for a partner', async () => {
    signInAs('platform');
    serve({ 'GET /admin/home': { attention: [], money: null, busiestFirms: null } });
    show('/');
    expect(await screen.findByText('Nothing needs you right now')).toBeInTheDocument();
    for (const hidden of ['Monthly income', 'Income by month', 'Busiest accounting firms']) expect(screen.queryByText(hidden)).not.toBeInTheDocument();
  });

  it('asks nothing of the home address for a partner', async () => {
    signInAs('partner');
    serve({});
    show('/');
    await waitFor(() => expect(calls.length).toBeGreaterThan(0));
    expect(asked('/admin/home')).toEqual([]);
    expect(screen.queryByText('Needs your attention')).not.toBeInTheDocument();
  });
});
