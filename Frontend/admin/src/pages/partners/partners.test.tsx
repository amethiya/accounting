import type { PlanView } from '@books/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { NewPartnerPage, PartnerDetailPage, PartnerListPage } from './index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { I18nextProvider, i18n, loadCopyForTest } from '../../shared/testing/i18nForTest.js';
import { TestProviders } from '../../shared/testing/renderTestUtils.js';
import { jsonResponse, resetSessionForTest } from '../../shared/testing/sessionTestUtils.js';

const ID = '11111111-1111-4111-8111-111111111111';
const FIRM = '22222222-2222-4222-8222-222222222222';
const BRAND = '33333333-3333-4333-8333-333333333333';
const ALL_KEYS = ['company.view', 'company.create', 'company.edit', 'users.view', 'users.create', 'users.edit', 'branding.view'];

const summary = {
  id: ID,
  name: 'Sharma & Co',
  slug: 'sharma',
  portalUrl: 'https://sharma.example.test',
  status: 'active',
  firmCount: 1,
  activeClientCount: 0,
  brand: { id: BRAND, name: 'Sharma Books', logoUrl: '/logo.svg', primaryLight: 'navy' },
  createdAt: '2026-12-01T00:00:00.000Z',
};
const detail = {
  ...summary,
  closedClientCount: 0,
  firms: [{ id: FIRM, name: 'Sharma & Co', registrationNumber: null, status: 'active', activeClientCount: 0 }],
  setup: { ownerJoined: true, brandCustomised: false, hasClients: false },
  canChangeStatus: true,
};
const page = (data: unknown[]) => ({ data, page: 1, pageSize: 25, total: data.length, totalPages: 1 });
const problem = (status: number, reason: string) => jsonResponse(status, { error: { code: 'CONFLICT', message: 'x', reason } });

type Call = { method: string; path: string; body: unknown };
type Handler = (call: Call) => Response | undefined;
let calls: Call[];

function serve(handler: Handler) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit) => {
      const call = { method: init.method ?? 'GET', path: String(url).replace(/^.*\/api\/v1/, ''), body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined };
      calls.push(call);
      const answer = handler(call) ?? (call.path.endsWith('/domain') ? jsonResponse(200, { defaultUrl: summary.portalUrl, hostingReady: true, domain: null }) : jsonResponse(200, page([])));
      return Promise.resolve(answer);
    }),
  );
}

function open(path: string) {
  render(
    <I18nextProvider i18n={i18n}>
      <TestProviders>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/partners" element={<PartnerListPage />} />
            <Route path="/partners/new" element={<NewPartnerPage />} />
            <Route path="/partners/:partnerId" element={<PartnerDetailPage />} />
          </Routes>
        </MemoryRouter>
      </TestProviders>
    </I18nextProvider>,
  );
  return userEvent.setup();
}

const actAs = (scopeType: 'platform' | 'partner', permissions = ALL_KEYS) =>
  useSessionStore.setState({ status: 'authenticated', accessToken: 't', defaultScope: { scopeType, scopeId: scopeType === 'partner' ? ID : null }, permissions });

beforeAll(async () => {
  // jsdom has neither; the select box asks for both.
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.scrollIntoView = () => undefined;
  await loadCopyForTest('partners', 'people', 'plans');
});
beforeEach(() => {
  resetSessionForTest();
  calls = [];
});
afterEach(() => vi.unstubAllGlobals());

describe('partner list', () => {
  it('offers Add a partner only when the server allows it', async () => {
    actAs('platform');
    serve(() => jsonResponse(200, { ...page([summary]), canOnboard: false }));
    open('/partners');
    expect(await screen.findByText('Only a Super Admin can add a partner')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Add a partner' })).not.toBeInTheDocument();
  });

  it("takes a partner's own person straight to their firm, without asking for the list", async () => {
    actAs('partner');
    serve(({ path }) => (path === `/admin/partners/${ID}` ? jsonResponse(200, { ...detail, canChangeStatus: false }) : undefined));
    open('/partners');
    expect(await screen.findByRole('heading', { name: 'Sharma & Co' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Suspend' })).not.toBeInTheDocument();
    expect(calls.some((call) => call.path.startsWith('/admin/partners?'))).toBe(false);
  });

  it('shows no data without the permission', () => {
    actAs('platform', []);
    serve(() => undefined);
    open('/partners');
    expect(screen.getByText("You don't have access to partners")).toBeInTheDocument();
    expect(calls).toEqual([]);
  });
});

describe('adding a partner', () => {
  const PLAN: PlanView = {
    id: '00000000-0000-4000-8000-000000000077', ownerType: 'platform', ownerId: null, code: 'firm', name: 'Firm plan', description: null, audience: 'partner', billingCycle: 'month', basePrice: '1000.00', pricePerClient: '50.00', currency: 'INR',
    trialDays: 14, isPublic: true, sortOrder: 10, status: 'active', features: [], limits: [], subscriberCount: 0, version: 1, updatedAt: '2026-12-01T00:00:00.000Z',
  };
  const server =
    (taken: string[]): Handler =>
    ({ method, path }) => {
      if (path.startsWith('/admin/partners?')) return jsonResponse(200, { ...page([]), canOnboard: true });
      if (path.startsWith('/admin/partners/slug-check')) {
        const slug = path.split('slug=')[1] ?? '';
        return jsonResponse(200, { slug, available: !taken.includes(slug), portalUrl: `https://${slug}.example.test` });
      }
      if (path.startsWith('/admin/plans')) return jsonResponse(200, { items: [PLAN] });
      if (method === 'POST') {
        return jsonResponse(201, { partnerId: ID, caFirmId: FIRM, brandId: BRAND, invitationId: ID, portalUrl: 'https://sharma-2.example.test', ownerEmail: 'asha@sharma.test' });
      }
      return undefined;
    };

  it('suggests an address, refuses a taken one, checks the owner, then sends everything once', async () => {
    actAs('platform');
    serve(server(['sharma-co']));
    const user = open('/partners/new');

    await user.click(await screen.findByRole('button', { name: 'Next' }));
    expect(screen.getByText('This field is required.')).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Firm's name/), 'Sharma & Co');
    await user.click(screen.getByRole('button', { name: 'Next' }));

    const address = screen.getByLabelText(/Web address/);
    expect(address).toHaveValue('sharma-co');
    expect(await screen.findByText('That address is taken. Try another one.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByLabelText(/Web address/)).toBeInTheDocument();
    await user.clear(address);
    await user.type(address, 'sharma-2');
    expect(await screen.findByText('Free. Clients will open https://sharma-2.example.test')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));

    await user.type(screen.getByLabelText(/Full name/), 'Asha Sharma');
    await user.type(screen.getByLabelText(/Email/), 'asha@sharma.test');
    await user.type(screen.getByLabelText(/Mobile number/), '12');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Enter 10 to 15 digits, with no spaces.')).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Mobile number/), '34567890');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('combobox', { name: /Plan/ })).toHaveTextContent(/nothing is limited or billed/);
    await user.click(screen.getByRole('combobox', { name: /Plan/ }));
    await user.click(await screen.findByRole('option', { name: /Firm plan/ }));
    await user.click(screen.getByRole('radio', { name: /Paid from today/ }));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Create partner' }));

    expect(await screen.findByText('Sharma & Co is ready')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add logo and colours' })).toHaveAttribute('href', `/branding/${BRAND}`);
    expect(calls.filter((call) => call.method === 'POST').map((call) => call.body)).toEqual([
      { name: 'Sharma & Co', slug: 'sharma-2', brandName: 'Sharma & Co', owner: { fullName: 'Asha Sharma', email: 'asha@sharma.test', phone: '1234567890' }, plan: { planId: PLAN.id, start: 'bill_now' } },
    ]);
  });

  it('does not show the form to someone who may not add partners', async () => {
    actAs('platform');
    serve(() => jsonResponse(200, { ...page([]), canOnboard: false }));
    open('/partners/new');
    expect(await screen.findByText('Only a Super Admin can add a partner')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Firm's name/)).not.toBeInTheDocument();
  });
});

describe('one partner', () => {
  const people: Handler = ({ path }) => {
    if (path === `/admin/partners/${ID}`) return jsonResponse(200, detail);
    return undefined;
  };

  it('asks before suspending, then sends the new status', async () => {
    actAs('platform');
    serve(people);
    const user = open(`/partners/${ID}`);
    await user.click(await screen.findByRole('button', { name: 'Suspend' }));
    const dialog = await screen.findByRole('alertdialog').catch(() => screen.getByRole('dialog'));
    expect(calls.some((call) => call.method === 'PATCH')).toBe(false);
    await user.click(within(dialog).getByRole('button', { name: 'Suspend' }));
    await waitFor(() => expect(calls).toContainEqual({ method: 'PATCH', path: `/partners/${ID}`, body: { status: 'suspended' } }));
  });

  it('says so when the partner is not theirs to see', async () => {
    actAs('partner');
    serve(() => problem(404, 'TENANCY_PARTNER_NOT_FOUND'));
    open(`/partners/${FIRM}`);
    expect(await screen.findByText('Partner not found')).toBeInTheDocument();
  });

  /** Answers a bulk request as the API does: a row called "Bad" has a problem. */
  const bulk =
    (failOnCommit: number): Handler =>
    (call) => {
      if (!call.path.endsWith('/clients/bulk')) return people(call);
      const body = call.body as { dryRun: boolean; rows: { name: string }[] };
      const commits = calls.filter((c) => c.path === call.path && !(c.body as { dryRun: boolean }).dryRun).length;
      if (!body.dryRun && commits === failOnCommit) return problem(422, 'TENANCY_BULK_CLIENTS_INVALID');
      return jsonResponse(200, {
        created: body.dryRun ? 0 : body.rows.length,
        rows: body.rows.map((row, index) => ({ index, name: row.name, gstin: null, pan: null, stateCode: null, issues: row.name === 'Bad' ? [{ field: 'gstin', code: 'GSTIN_INVALID' }] : [] })),
      });
    };

  async function pasteAndCheck(user: ReturnType<typeof userEvent.setup>, text: string) {
    await user.click((await screen.findAllByRole('button', { name: 'Add clients' }))[0]!);
    await user.click(screen.getByLabelText('Clients'));
    await user.paste(text);
    await user.click(screen.getByRole('button', { name: 'Check' }));
  }

  it('will not add clients while a row has a problem', async () => {
    actAs('platform');
    serve(bulk(0));
    const user = open(`/partners/${ID}`);
    await pasteAndCheck(user, 'Good\nBad');
    expect(await screen.findByText('1 client needs fixing')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add 2 clients' })).toBeDisabled();
  });

  it('adds in groups; after a failure only the clients not yet added are left to retry', async () => {
    actAs('platform');
    serve(bulk(2));
    const user = open(`/partners/${ID}`);
    await pasteAndCheck(user, Array.from({ length: 30 }, (_, i) => `Client ${i + 1}`).join('\n'));
    await user.click(await screen.findByRole('button', { name: 'Add 30 clients' }));
    expect(await screen.findByText(/25 clients were added\. The rest are still below\./)).toBeInTheDocument();
    const left = (screen.getByLabelText<HTMLTextAreaElement>('Clients')).value.split('\n').map((line) => line.split('\t')[0]);
    expect(left).toEqual(['Client 26', 'Client 27', 'Client 28', 'Client 29', 'Client 30']);
  });

  it('hides people from someone who may not see them', async () => {
    actAs('partner', ['company.view']);
    serve(people);
    open(`/partners/${ID}`);
    await screen.findByRole('heading', { name: 'Sharma & Co' });
    expect(screen.queryByText('People')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add clients' })).not.toBeInTheDocument();
    expect(calls.map((call) => call.path)).toEqual([`/admin/partners/${ID}`]);
  });
});

describe("the firm's own web address", () => {
  const EMPTY = { defaultUrl: 'https://sharma.example.test', hostingReady: true, domain: null };
  const withDomain = (found: boolean) => ({
    ...EMPTY,
    domain: {
      hostname: 'books.sharma.in',
      url: 'https://books.sharma.in',
      status: found ? 'connected' : 'waiting',
      records: [
        { purpose: 'route', type: 'CNAME', name: 'books.sharma.in', value: 'example.test', found },
        { purpose: 'owner', type: 'TXT', name: '_app-verify.books.sharma.in', value: 'verify-abc', found },
      ],
      lastCheckedAt: null,
      connectedAt: null,
    },
  });
  /** Keeps the address the way the server would: saved, then found at the first check. */
  const serveDomain = (start: unknown) => {
    let view = start;
    serve(({ method, path }) => {
      if (path.startsWith(`/branding/partners/${ID}/domain`)) {
        if (method === 'PUT') view = withDomain(false);
        if (method === 'POST') view = withDomain(true);
        if (method === 'DELETE') view = EMPTY;
        return jsonResponse(200, view);
      }
      return path === `/admin/partners/${ID}` ? jsonResponse(200, detail) : undefined;
    });
  };
  const EDIT = [...ALL_KEYS, 'branding.edit'];

  it('saves a pasted address, shows the two records and connects once they are found', async () => {
    actAs('partner', EDIT);
    serveDomain(EMPTY);
    const user = open(`/partners/${ID}`);
    const field = await screen.findByLabelText('Web address');
    await user.type(field, 'not an address');
    await user.click(screen.getByRole('button', { name: 'Save address' }));
    expect(screen.getByText('Enter an address such as books.sharma.in.')).toBeInTheDocument();
    expect(calls.some((call) => call.method === 'PUT')).toBe(false);

    await user.clear(field);
    await user.type(field, 'https://Books.Sharma.in/');
    await user.click(screen.getByRole('button', { name: 'Save address' }));
    expect(await screen.findByText('_app-verify.books.sharma.in')).toBeInTheDocument();
    expect(calls).toContainEqual({ method: 'PUT', path: `/branding/partners/${ID}/domain`, body: { hostname: 'books.sharma.in' } });
    expect(screen.getAllByText('Not found yet')).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: 'Check now' }));
    expect(await screen.findByRole('link', { name: 'books.sharma.in' })).toHaveAttribute('href', 'https://books.sharma.in');
    expect(screen.getAllByText('Found')).toHaveLength(2);
  });

  it('asks before removing the address', async () => {
    actAs('platform', EDIT);
    serveDomain(withDomain(true));
    const user = open(`/partners/${ID}`);
    await user.click(await screen.findByRole('button', { name: 'Remove address' }));
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false);
    const dialog = await screen.findByRole('alertdialog').catch(() => screen.getByRole('dialog'));
    await user.click(within(dialog).getByRole('button', { name: 'Remove address' }));
    expect(await screen.findByLabelText('Web address')).toBeInTheDocument();
  });

  it('waits until the app itself is online', async () => {
    actAs('platform', EDIT);
    serveDomain({ ...EMPTY, hostingReady: false });
    open(`/partners/${ID}`);
    expect(await screen.findByText('The app is not online yet')).toBeInTheDocument();
    expect(screen.getByLabelText('Web address')).toBeDisabled();
  });

  it('only shows it to someone who may look but not change', async () => {
    actAs('partner');
    serveDomain(withDomain(true));
    open(`/partners/${ID}`);
    expect(await screen.findByText('Connected')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Check now' })).not.toBeInTheDocument();
  });
});

describe('roles the clients can use', () => {
  const OWNER = { id: '44444444-4444-4444-8444-444444444444', name: 'Business Owner', description: null, offered: true, alwaysOffered: true };
  const AUDITOR = { id: '55555555-5555-4555-8555-555555555555', name: 'Auditor', description: 'Reads everything', offered: true, alwaysOffered: false };
  const serveRoles = (canEdit: boolean) =>
    serve(({ method, path }) => {
      if (path === `/partners/${ID}/client-roles`) {
        return jsonResponse(200, { roles: [OWNER, { ...AUDITOR, offered: method === 'GET' }], canEdit });
      }
      return path === `/admin/partners/${ID}` ? jsonResponse(200, detail) : undefined;
    });

  it('stops offering a role, and never the one that manages users', async () => {
    actAs('partner', [...ALL_KEYS, 'roles.view', 'roles.edit']);
    serveRoles(true);
    const user = open(`/partners/${ID}`);
    expect(await screen.findByRole('checkbox', { name: 'Business Owner' })).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'Auditor' }));
    const card = screen.getByRole('checkbox', { name: 'Auditor' }).closest('section') ?? document.body;
    await user.click(within(card).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls).toContainEqual({ method: 'PUT', path: `/partners/${ID}/client-roles`, body: { blockedRoleIds: [AUDITOR.id] } }));
    await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Auditor' })).not.toBeChecked());
  });

  it('only shows the list to someone who may look but not change', async () => {
    actAs('partner', [...ALL_KEYS, 'roles.view']);
    serveRoles(false);
    open(`/partners/${ID}`);
    expect(await screen.findByRole('checkbox', { name: 'Auditor' })).toBeDisabled();
  });
});
