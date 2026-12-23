import type { FirmFeeListResponse, FirmFeeRow } from '@books/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { PracticeFeesPage } from './PracticeFeesPage.js';
import * as client from '../../shared/api/client.js';
import * as feesApi from '../../shared/api/firm-fees.js';
import { i18n, initI18n } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { TestProviders } from '../../shared/testing/renderTestUtils.js';
import { resetSessionForTest } from '../../shared/testing/sessionTestUtils.js';
import { TEST_BRAND } from '../../shared/testing/testBrand.js';

/** T-5802 - the client fees screen: what it says, what setting a fee sends, and exactly what the one billing press does. */

const FIRM = '11111111-1111-4111-8111-111111111111';
const OWN = '22222222-2222-4222-8222-222222222222';
const ITEM = '33333333-3333-4333-8333-333333333333';
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const fee = { amount: '1500.00', frequency: 'monthly', startMonth: '2026-04', endMonth: null, description: null, version: 2 } as const;
const period = { from: '2026-12-01', to: '2026-12-31' };
const row = (n: number, name: string, over: Partial<FirmFeeRow> = {}): FirmFeeRow => ({ company: { id: id(n), name }, fee, state: 'to_bill', period, invoice: null, ...over });
const ROWS = [
  row(1, 'Asha Traders'),
  row(2, 'Bela Stores', { state: 'billed', invoice: { id: id(90), number: 'INV/7', status: 'posted', total: '1770.00' } }),
  row(3, 'Chetan Mills', { state: 'no_fee', fee: null, period: null }),
];
const board = (over: Partial<FirmFeeListResponse> = {}): FirmFeeListResponse => ({
  data: ROWS, page: 1, pageSize: 50, total: 3, totalPages: 1, month: '2026-12', currentMonth: '2026-12',
  settings: { company: { id: OWN, name: 'Rao & Co' }, item: { id: ITEM, name: 'Accounting fees' }, usable: true, version: 1 },
  can: { edit: true }, summary: { toBill: { count: 1, amount: '1500.00' }, billed: { count: 1, amount: '1770.00' }, notDue: 0, noFee: 1 },
  toBillIds: [id(1)], missed: null, ...over,
});

const read = vi.spyOn(feesApi, 'listFirmFees');
const set = vi.spyOn(feesApi, 'setFirmFees');
const removeFee = vi.spyOn(feesApi, 'removeFirmFee');
const options = vi.spyOn(feesApi, 'getFirmFeeOptions');
const saveSettings = vi.spyOn(feesApi, 'saveFirmFeeSettings');
const fetchSpy = vi.spyOn(client, 'apiFetch');
const done = (over: object = {}) => ({ created: 1, posted: 0, leftAsDraft: [], notBilled: [], ...over });

function renderPage(url = '/practice/fees') {
  render(
    <I18nextProvider i18n={i18n}><TestProviders>
      <MemoryRouter initialEntries={[url]}>
        <PracticeFeesPage />
      </MemoryRouter>
    </TestProviders></I18nextProvider>,
  );
  return userEvent.setup();
}

beforeAll(async () => {
  await initI18n({ brand: TEST_BRAND });
  await i18n.changeLanguage('en');
  await i18n.loadNamespaces(['firmFees', 'masters', 'validation', 'errors']);
});
beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }));
  resetSessionForTest();
  useSessionStore.setState({ status: 'authenticated', permissions: ['settings.view'], actingContext: { kind: 'scope', scopeType: 'ca_firm', scopeId: FIRM }, contextStatus: 'ready' });
  read.mockReset().mockResolvedValue(board());
  set.mockReset().mockResolvedValue(undefined);
  removeFee.mockReset().mockResolvedValue(undefined);
  options.mockReset().mockResolvedValue({ companies: [{ id: OWN, name: 'Rao & Co' }], services: [{ id: ITEM, name: 'Accounting fees' }] });
  saveSettings.mockReset().mockResolvedValue(undefined);
  fetchSpy.mockReset().mockResolvedValue(done());
});
afterEach(() => {
  vi.unstubAllGlobals();
});
const lineOf = async (name: string) => (await screen.findByText(name)).closest('tr')!;

describe('PracticeFeesPage', () => {
  it('shows each fee and where the month stands', async () => {
    renderPage();
    const waiting = await lineOf('Asha Traders');
    expect(within(waiting).getByText('To bill')).toBeInTheDocument();
    expect(within(waiting).getByText('Every month')).toBeInTheDocument();
    expect(within(await lineOf('Bela Stores')).getByText('INV/7')).toBeInTheDocument();
    expect(within(await lineOf('Chetan Mills')).getByText('No fee set')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bill 1 client' })).toBeEnabled();
  });

  it('gives several clients the same fee, with the version each one had', async () => {
    const user = renderPage();
    await user.click(await screen.findByRole('checkbox', { name: 'Select Asha Traders' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Chetan Mills' }));
    await user.click(screen.getByRole('button', { name: 'Set the same fee' }));
    const form = await screen.findByRole('dialog', { name: 'Fee for 2 clients' });
    expect(within(form).getByText(/1 of them already has a fee/)).toBeInTheDocument();
    await user.click(within(form).getByRole('button', { name: 'Save' }));
    expect(set).not.toHaveBeenCalled();
    await user.type(within(form).getByRole('textbox', { name: /^Fee/ }), '2500');
    await user.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(set).toHaveBeenCalledTimes(1));
    expect(set.mock.calls[0]).toEqual([
      FIRM,
      expect.objectContaining({ clients: [{ companyId: id(1), version: 2 }, { companyId: id(3), version: 0 }], amount: expect.stringMatching(/^2500(\.00)?$/), frequency: 'monthly', endMonth: null, description: null }),
    ]);
  });

  it('bills everyone waiting with one press, fifty at a time, in the firm\'s own company', async () => {
    const toBillIds = Array.from({ length: 120 }, (_, i) => id(i + 1));
    read.mockResolvedValue(board({ toBillIds, summary: { ...board().summary, toBill: { count: 120, amount: '180000.00' } } }));
    fetchSpy.mockResolvedValueOnce(done({ created: 50 })).mockResolvedValueOnce(done({ created: 49, notBilled: [{ client: 'Dev Foods', reason: 'state_missing' }] })).mockResolvedValueOnce(done({ created: 20 }));
    const user = renderPage();
    await user.click(await screen.findByRole('button', { name: 'Bill all 120 clients' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/1,80,000\.00 before GST.*Rao & Co/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Make 120 invoices' }));
    expect(await screen.findByText('119 invoices made')).toBeInTheDocument();
    expect(screen.getByText(/state is not filled in: Dev Foods/)).toBeInTheDocument();
    const sent = fetchSpy.mock.calls.map(([path, init]) => ({ path, acting: init?.acting, body: init?.body as { companyIds: string[]; post: boolean; firmId: string } }));
    expect(sent.map((s) => s.body.companyIds.length)).toEqual([50, 50, 20]);
    expect(sent.flatMap((s) => s.body.companyIds)).toEqual(toBillIds);
    expect(sent.every((s) => s.path === '/firm-fees/invoices' && !s.body.post && s.body.firmId === FIRM)).toBe(true);
    expect(sent[0]?.acting).toEqual({ kind: 'company', companyId: OWN });
  });

  it('finishes the invoices only when that is chosen, and stays open when it fails', async () => {
    fetchSpy.mockRejectedValueOnce(new client.ApiError(409, 'CONFLICT', 'x', undefined, { reason: 'FIRM_FEE_SETTINGS_MISSING' }));
    const user = renderPage();
    await user.click(await screen.findByRole('button', { name: 'Bill 1 client' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('radio', { name: /Finish them now/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Make 1 invoice' }));
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
    expect(fetchSpy.mock.calls[0]?.[1]?.body).toMatchObject({ post: true });
  });

  it('asks for the company and service first', async () => {
    read.mockResolvedValue(board({ settings: null }));
    const user = renderPage();
    expect(await screen.findByText('Choose what to bill from first')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bill 1 client' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Billing settings' }));
    const form = await screen.findByRole('dialog', { name: 'Billing settings' });
    await user.click(within(form).getByRole('combobox', { name: /own company/ }));
    await user.click(await screen.findByRole('option', { name: 'Rao & Co' }));
    await waitFor(() => expect(options).toHaveBeenCalledWith(FIRM, OWN, expect.anything()));
    await user.click(within(form).getByRole('combobox', { name: /Service to bill/ }));
    await user.click(await screen.findByRole('option', { name: 'Accounting fees' }));
    await user.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(saveSettings).toHaveBeenCalledWith(FIRM, { companyId: OWN, itemId: ITEM, version: 0 }));
  });

  it('points out a month nobody billed and goes there', async () => {
    const now = new Date();
    const before = new Date(now.getFullYear(), now.getMonth() - 2, 1);
    const month = `${before.getFullYear()}-${String(before.getMonth() + 1).padStart(2, '0')}`;
    read.mockResolvedValue(board({ missed: { month, count: 3 } }));
    const user = renderPage();
    await user.click(await screen.findByRole('button', { name: /^Go to/ }));
    await waitFor(() => expect(read.mock.calls.at(-1)?.[1]).toMatchObject({ month }));
  });

  it('removes a fee only after asking', async () => {
    const user = renderPage();
    await user.click(await screen.findByRole('button', { name: 'Actions for Asha Traders' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Remove fee' }));
    const ask = await screen.findByRole('alertdialog');
    expect(removeFee).not.toHaveBeenCalled();
    await user.click(within(ask).getByRole('button', { name: 'Remove fee' }));
    await waitFor(() => expect(removeFee).toHaveBeenCalledWith(FIRM, id(1), 2));
  });
});
