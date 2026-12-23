import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { PlatformStaffPage } from './PlatformStaffPage.js';
import { SupportAccessPage } from './SupportAccessPage.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { I18nextProvider, i18n, loadCopyForTest } from '../../shared/testing/i18nForTest.js';
import { TestProviders } from '../../shared/testing/renderTestUtils.js';
import { jsonResponse, resetSessionForTest } from '../../shared/testing/sessionTestUtils.js';

const ME = '11111111-1111-4111-8111-111111111111';
const RAVI = '22222222-2222-4222-8222-222222222222';
const COMPANY = '33333333-3333-4333-8333-333333333333';
const ACCESS = '44444444-4444-4444-8444-444444444444';
const ROLE = '55555555-5555-4555-8555-555555555555';
const T = '2026-12-01T00:00:00.000Z';

const page = (data: unknown[]) => ({ data, page: 1, pageSize: 25, total: data.length, totalPages: 1 });
const member = (userId: string, fullName: string, isSelf: boolean) => ({
  userId, fullName, email: `${fullName.toLowerCase()}@test.local`, phone: null, accountStatus: 'active', memberStatus: 'active',
  roles: [{ assignmentId: ROLE, roleId: ROLE, slug: 'support-agent', name: 'Support Agent' }], previousRoles: [], joinedAt: T, deactivatedAt: null, deactivatedBy: null, isSelf,
});
const access = (state: string, over: object = {}) => ({
  id: ACCESS, company: { id: COMPANY, name: 'Gupta Traders' }, requestedBy: { userId: ME, fullName: 'Meera' }, reason: 'GST total looks wrong', state, requestedAt: T,
  decidedBy: null, decidedAt: null, expiresAt: state === 'active' ? T : null, endedBy: null, endedAt: null, isMine: true, ...over,
});

type Call = { method: string; path: string; body: unknown };
let calls: Call[];

function serve(handler: (call: Call) => Response | undefined) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit) => {
      const call = { method: init.method ?? 'GET', path: String(url).replace(/^.*\/api\/v1/, ''), body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined };
      calls.push(call);
      return Promise.resolve(handler(call) ?? jsonResponse(200, page([])));
    }),
  );
}

function signInAs(scopeType: 'platform' | 'partner', permissions: string[]) {
  resetSessionForTest();
  useSessionStore.setState({ status: 'authenticated', accessToken: 'token', permissions, defaultScope: { scopeType, scopeId: scopeType === 'partner' ? RAVI : null } });
}

function show(element: JSX.Element) {
  render(
    <I18nextProvider i18n={i18n}>
      <TestProviders>
        <MemoryRouter>{element}</MemoryRouter>
      </TestProviders>
    </I18nextProvider>,
  );
  return userEvent.setup();
}

beforeAll(() => loadCopyForTest('people', 'support', 'common', 'errors', 'validation'));
beforeEach(() => {
  calls = [];
});
afterEach(() => vi.unstubAllGlobals());

describe('platform staff', () => {
  const staff = (call: Call) => (call.path.startsWith('/platform/members?') ? jsonResponse(200, page([member(ME, 'Meera', true), member(RAVI, 'Ravi', false)])) : undefined);

  it('removes a colleague after asking, and never offers changes to yourself', async () => {
    signInAs('platform', ['users.view', 'users.create', 'users.edit']);
    serve(staff);
    const user = show(<PlatformStaffPage />);
    const mine = (await screen.findByText('Meera')).closest('li')!;
    expect(within(mine).queryByRole('button')).not.toBeInTheDocument();
    const his = screen.getByText('Ravi').closest('li')!;
    await user.click(within(his).getByRole('button', { name: 'Remove access' }));
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    await user.click(within(await screen.findByRole('alertdialog').catch(() => screen.findByRole('dialog'))).getByRole('button', { name: 'Remove access' }));
    await waitFor(() => expect(calls).toContainEqual(expect.objectContaining({ method: 'POST', path: `/platform/members/${RAVI}/deactivate` })));
  });

  it('shows support staff the list without buttons, and a partner nothing', async () => {
    signInAs('platform', ['users.view']);
    serve(staff);
    show(<PlatformStaffPage />);
    await screen.findByText('Ravi');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('asks the server nothing for a partner', () => {
    signInAs('partner', ['users.view', 'users.create', 'users.edit']);
    serve(staff);
    show(<PlatformStaffPage />);
    expect(screen.getByText("You don't have access to staff accounts")).toBeInTheDocument();
    expect(calls).toEqual([]);
  });
});

describe('support access', () => {
  it('needs a company and a reason, then sends the request', async () => {
    signInAs('platform', ['company.view', 'tasks.view', 'tasks.create']);
    serve((call) => {
      if (call.method === 'POST') return jsonResponse(201, access('requested'));
      if (call.path.startsWith('/companies?')) {
        return jsonResponse(200, page([{ id: COMPANY, name: 'Gupta Traders', legalName: null, gstin: null, stateCode: '27', status: 'active', partnerId: null, via: { scopeType: 'platform', scopeId: null, name: 'Platform' } }]));
      }
      return undefined;
    });
    const user = show(<SupportAccessPage />);
    await screen.findByText('No requests yet');
    await user.click(screen.getByRole('button', { name: 'Ask a company' }));
    await user.click(screen.getByRole('button', { name: 'Send request' }));
    expect(screen.getByText('Choose a company.')).toBeInTheDocument();
    expect(screen.getByText('Say why, in up to 500 characters.')).toBeInTheDocument();
    await user.click(screen.getByRole('combobox'));
    await user.click(await screen.findByRole('option', { name: /Gupta Traders/ }));
    await user.type(screen.getByRole('textbox', { name: /Why do you need to look/ }), '  GST total looks wrong ');
    await user.click(screen.getByRole('button', { name: 'Send request' }));
    await waitFor(() => expect(calls).toContainEqual({ method: 'POST', path: '/admin/support-access', body: { companyId: COMPANY, reason: 'GST total looks wrong' } }));
  });

  it('lets only the person who asked finish an open window', async () => {
    signInAs('platform', ['tasks.view', 'tasks.create', 'tasks.edit']);
    const theirs = access('active', { id: RAVI, isMine: false, company: { id: COMPANY, name: 'Rao Stores' }, requestedBy: { userId: RAVI, fullName: 'Ravi' } });
    serve((call) => (call.method === 'POST' ? jsonResponse(200, access('ended')) : jsonResponse(200, page([access('active'), theirs]))));
    const user = show(<SupportAccessPage />);
    expect(await screen.findByText('Rao Stores')).toBeInTheDocument();
    const done = screen.getAllByRole('button', { name: "I'm done" });
    expect(done).toHaveLength(1);
    await user.click(done[0]!);
    await waitFor(() => expect(calls).toContainEqual(expect.objectContaining({ method: 'POST', path: `/admin/support-access/${ACCESS}/end` })));
  });
});
