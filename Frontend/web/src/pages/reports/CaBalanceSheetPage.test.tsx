import type { CaBalanceSheetResponse, CaFormatNoteRow } from '@books/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Suspense } from 'react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { CaBalanceSheetPage } from './CaBalanceSheetPage.js';
import * as accountingApi from '../../shared/api/accounting.js';
import * as caApi from '../../shared/api/caBalanceSheet.js';
import * as reportsApi from '../../shared/api/reports.js';
import { i18n, initI18n } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { TestProviders } from '../../shared/testing/renderTestUtils.js';
import { resetSessionForTest } from '../../shared/testing/sessionTestUtils.js';
import { TEST_BRAND } from '../../shared/testing/testBrand.js';

/** T-5801 - the balance sheet in the CA format: what the page shows, and what moving a ledger and writing a note send. */
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const row = (over: Partial<CaFormatNoteRow>): CaFormatNoteRow => ({ kind: 'row', depth: 0, name: null, labelKey: null, percent: null, amounts: ['0.00', '0.00'], ...over });
const DATA = {
  meta: { key: 'balance_sheet_ca', generatedAt: '2026-04-01T00:00:00.000Z', asOf: '2026-03-31', currency: 'INR', warnings: [] },
  financialYear: { label: '2025-26', startDate: '2025-04-01', endDate: '2026-03-31' },
  columns: [{ key: 'asOf', asOf: '2026-03-31', basis: 'books' }, { key: 'previous', asOf: '2025-03-31', basis: 'books' }],
  lines: [
    { head: 'owners_capital', noteNo: 2, amounts: ['700000.00', '500000.00'] },
    { head: 'cash_bank', noteNo: 3, amounts: ['700000.00', '500000.00'] },
  ],
  sectionTotals: { owners_funds: ['700000.00', '500000.00'], non_current_liabilities: ['0.00', '0.00'], current_liabilities: ['0.00', '0.00'], non_current_assets: ['0.00', '0.00'], current_assets: ['700000.00', '500000.00'] },
  totals: { liabilities: ['700000.00', '500000.00'], assets: ['700000.00', '500000.00'] },
  balanced: true,
  notes: [
    { no: 1, head: null, textKey: 'policies', rows: [] },
    {
      no: 2, head: 'owners_capital', textKey: null,
      rows: [row({ kind: 'heading', name: 'Asha capital', amounts: [null, null] }), row({ depth: 1, labelKey: 'share', percent: '60.00', amounts: ['200000.00', null] }), row({ kind: 'total', labelKey: 'total', amounts: ['700000.00', '500000.00'] })],
    },
    { no: 3, head: 'cash_bank', textKey: null, rows: [row({ name: 'City Bank', amounts: ['700000.00', '500000.00'] }), row({ kind: 'total', labelKey: 'total', amounts: ['700000.00', '500000.00'] })] },
  ],
  texts: [
    { key: 'policies', text: 'Accrual basis.', version: null, carriedFrom: '2024-25' },
    ...(['borrowings', 'msme', 'contingent', 'other'] as const).map((key) => ({ key, text: '', version: null, carriedFrom: null })),
  ],
  ledgers: [
    { ledgerId: id(1), name: 'Asha capital', groupName: 'Capital Account', nature: 'liability', head: 'owners_capital', chosen: false, amounts: ['700000.00', '500000.00'] },
    { ledgerId: id(2), name: 'City Bank', groupName: 'Bank Accounts', nature: 'asset', head: 'cash_bank', chosen: true, amounts: ['700000.00', '500000.00'] },
  ],
  checks: [{ code: 'contingent_missing', names: [], heads: [], count: 0 }, { code: 'other_side', names: ['A', 'B', 'C', 'D', 'E'], heads: [], count: 7 }],
} satisfies CaBalanceSheetResponse;

const read = vi.spyOn(caApi, 'getCaBalanceSheet');
const move = vi.spyOn(caApi, 'moveCaLedger');
const save = vi.spyOn(caApi, 'saveCaNote');
const years = vi.spyOn(accountingApi, 'listFinancialYears');
const catalog = vi.spyOn(reportsApi, 'getReportCatalog');

function renderPage() {
  render(
    <I18nextProvider i18n={i18n}><TestProviders>
      <MemoryRouter initialEntries={['/reports/balance-sheet-ca']}><Suspense fallback={null}><CaBalanceSheetPage /></Suspense></MemoryRouter>
    </TestProviders></I18nextProvider>,
  );
  return userEvent.setup();
}

beforeAll(async () => {
  await initI18n({ brand: TEST_BRAND });
  await i18n.changeLanguage('en');
  await i18n.loadNamespaces(['reports', 'common', 'accounting', 'masters', 'validation', 'errors']);
});
beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }));
  resetSessionForTest();
  useSessionStore.setState({ status: 'authenticated', permissions: ['reports.view', 'accounting.view', 'accounting.edit'], activeCompanyId: id(9), actingContext: { kind: 'company', companyId: id(9) }, contextStatus: 'ready' });
  read.mockReset().mockResolvedValue(DATA);
  move.mockReset().mockResolvedValue(undefined);
  save.mockReset().mockResolvedValue(undefined);
  years.mockReset().mockResolvedValue([
    { id: id(21), label: '2026-27', startDate: '2026-04-01', endDate: '2027-03-31' },
    { id: id(20), label: '2025-26', startDate: '2025-04-01', endDate: '2026-03-31' },
  ] as Awaited<ReturnType<typeof accountingApi.listFinancialYears>>);
  catalog.mockReset().mockResolvedValue({ groups: [{ group: 'financial', items: [{ key: 'balance_sheet_ca', group: 'financial', canExport: true, canPrint: true, favourite: false }] }], favourites: [] });
});

describe('CaBalanceSheetPage', () => {
  it('opens on the year that ended last, with last year beside it and every note reachable', async () => {
    renderPage();
    // The first page of the file also waits for the words to load.
    const sheet = await screen.findByRole('table', { name: 'Balance sheet (CA format)' }, { timeout: 10_000 });
    expect(read).toHaveBeenCalledWith('2026-03-31');
    expect(within(sheet).getByRole('columnheader', { name: '31-03-2025' })).toBeInTheDocument();
    expect(within(sheet).getByRole('link', { name: 'Go to note 2' })).toHaveAttribute('href', '#ca-note-2');
    // A part with nothing in it is left out.
    expect(within(sheet).queryByText('2. Non-current liabilities')).not.toBeInTheDocument();
    const notes = screen.getByRole('table', { name: 'Notes to the balance sheet' });
    expect(within(notes).getByText('60.00%')).toBeInTheDocument();
    expect(within(notes).getByText(/Accrual basis/)).toBeInTheDocument();
    expect(within(notes).getByText(/Carried forward from 2024-25/)).toBeInTheDocument();
  });

  it('says what a CA should check', async () => {
    renderPage();
    expect(await screen.findByText('What your CA should check')).toBeInTheDocument();
    expect(screen.getByText(/Contingent liabilities .* are not written/)).toBeInTheDocument();
    expect(screen.getByText(/\(A, B, C, D, E and 2 more\)/)).toBeInTheDocument();
  });

  it('moves a ledger, and puts a moved one back', async () => {
    const user = renderPage();
    await user.click(await screen.findByRole('button', { name: 'Move a ledger' }));
    const drawer = await screen.findByRole('dialog', { name: 'Move a ledger' });
    await user.click(within(drawer).getByRole('button', { name: 'Put City Bank back' }));
    await waitFor(() => expect(move).toHaveBeenCalledWith({ ledgerId: id(2), head: null }));
    await user.click(within(drawer).getByRole('combobox', { name: /^Ledger/ }));
    await user.click(await screen.findByRole('option', { name: /Asha capital/ }));
    await user.click(within(drawer).getByRole('combobox', { name: /^Show it under/ }));
    await user.click(await screen.findByRole('option', { name: /Owners' current account/ }));
    await user.click(within(drawer).getByRole('button', { name: 'Move' }));
    await waitFor(() => expect(move).toHaveBeenLastCalledWith({ ledgerId: id(1), head: 'owners_current' }));
  });

  it('saves only the notes that changed, for the year on screen', async () => {
    const user = renderPage();
    await user.click(await screen.findByRole('button', { name: 'Write notes' }));
    const drawer = await screen.findByRole('dialog', { name: 'Write notes' });
    await user.type(within(drawer).getByRole('textbox', { name: /^Contingent/ }), 'None');
    await user.click(within(drawer).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(save.mock.calls).toEqual([[{ asOf: '2026-03-31', key: 'contingent', text: 'None', expectedVersion: null }]]));
  });

  it('offers no changes to someone who may only read', async () => {
    useSessionStore.setState({ permissions: ['reports.view', 'accounting.view'] });
    renderPage();
    await screen.findByRole('table', { name: 'Balance sheet (CA format)' });
    expect(screen.queryByRole('button', { name: 'Move a ledger' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Write notes' })).not.toBeInTheDocument();
  });
});
