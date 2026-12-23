import type { PracticeGstAnnualResponse, PracticeGstAnnualRow } from '@books/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { PracticeGstAnnualPage } from './PracticeGstAnnualPage.js';
import * as gstApi from '../../shared/api/gst.js';
import { i18n, initI18n } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { TestProviders } from '../../shared/testing/renderTestUtils.js';
import { resetSessionForTest } from '../../shared/testing/sessionTestUtils.js';
import { TEST_BRAND } from '../../shared/testing/testBrand.js';

/** T-5803 - the yearly GST return board: what it says, how it filters, and exactly what an update sends. */

const FIRM = '11111111-1111-4111-8111-111111111111';
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const blank = { need: 'auto', status: 'not_started', filedOn: null, arn: null, reconciliationFiled: false, note: null, version: 0 } as const;
const row = (n: number, name: string, over: Partial<PracticeGstAnnualRow> = {}): PracticeGstAnnualRow => ({
  company: { id: id(n), name, gstin: `27AAAPA000${n}A1Z5` },
  need: 'needed', reason: 'sales_over', reconciliation: false, record: blank, overdue: false, returns: { filed: 22, total: 24 }, ...over,
});
const board = (data: PracticeGstAnnualRow[], can = { edit: true, file: true }): PracticeGstAnnualResponse => ({
  data, page: 1, pageSize: 50, total: data.length, totalPages: 1, fy: 2025, due: '2026-12-31',
  limits: { annual: '20000000.00', reconciliation: '50000000.00' }, can,
  summary: { clients: 4, toFile: 2, overdue: 1, check: 1, filed: 1, notNeeded: 0 },
});
const ROWS = [
  row(1, 'Asha Traders', { overdue: true, reconciliation: true }),
  row(2, 'Bela Stores', { need: 'check', reason: 'no_sales' }),
  row(3, 'Chetan Mills', { record: { ...blank, status: 'filed', filedOn: '2026-10-05', arn: 'AA270425123456Z', version: 2 } }),
];

const read = vi.spyOn(gstApi, 'getPracticeGstAnnual');
const write = vi.spyOn(gstApi, 'saveGstAnnualReturn');
const lastParams = () => read.mock.calls.at(-1)?.[1];

function renderPage(url = '/practice/gst-annual') {
  render(
    <I18nextProvider i18n={i18n}><TestProviders>
      <MemoryRouter initialEntries={[url]}>
        <PracticeGstAnnualPage />
      </MemoryRouter>
    </TestProviders></I18nextProvider>,
  );
  return userEvent.setup();
}

beforeAll(async () => {
  await initI18n({ brand: TEST_BRAND });
  await i18n.changeLanguage('en');
  await i18n.loadNamespaces(['gst', 'masters', 'validation', 'errors']);
});
beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }));
  resetSessionForTest();
  useSessionStore.setState({ status: 'authenticated', permissions: ['company.view'], actingContext: { kind: 'scope', scopeType: 'ca_firm', scopeId: FIRM }, contextStatus: 'ready' });
  read.mockReset().mockResolvedValue(board(ROWS));
  write.mockReset().mockResolvedValue({ ...blank, version: 1 });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('PracticeGstAnnualPage', () => {
  it('says who needs it, why, and how far each client is', async () => {
    renderPage();
    const late = (await screen.findByText('Asha Traders')).closest('tr')!;
    expect(within(late).getByText('Sales are above the limit')).toBeInTheDocument();
    expect(within(late).getByText('Overdue')).toBeInTheDocument();
    expect(within(late).getByText('22 of 24')).toBeInTheDocument();
    expect(within(screen.getByText('Bela Stores').closest('tr')!).getByText('No sales in the books')).toBeInTheDocument();
    expect(within(screen.getByText('Chetan Mills').closest('tr')!).getByText('Filed on 05-10-2026')).toBeInTheDocument();
    expect(screen.getByText(/due 31-12-2026/)).toBeInTheDocument();
    expect(screen.getByText(/2,00,00,000/)).toBeInTheDocument();
  });

  it.each([['Overdue', 'overdue'], ['Still to file', 'to_file'], ['Please check', 'check'], ['Filed', 'filed'], ['Not needed', 'not_needed']])('the %s tile filters the list', async (label, filter) => {
    const user = renderPage();
    await screen.findByText('Asha Traders');
    await user.click(screen.getAllByRole('button').find((b) => b.textContent?.startsWith(label))!);
    await waitFor(() => expect(lastParams()).toMatchObject({ status: filter }));
  });

  it('opens on the last finished year and ignores a year that makes no sense', async () => {
    renderPage('/practice/gst-annual?fy=1999');
    await screen.findByText('Asha Traders');
    const now = new Date();
    expect(lastParams()?.fy).toBe(now.getMonth() >= 3 ? now.getFullYear() - 1 : now.getFullYear() - 2);
  });

  it('sends the whole record for that client', async () => {
    read.mockResolvedValue(board([row(1, 'Asha Traders', { record: { ...blank, status: 'filed', filedOn: '2026-10-05', version: 3 } })]));
    const user = renderPage();
    await user.click(await screen.findByRole('button', { name: 'Update Asha Traders' }));
    const form = await screen.findByRole('dialog', { name: 'Asha Traders' });
    await user.type(within(form).getByRole('textbox', { name: /Acknowledgement number/ }), 'AA270425123456Z');
    await user.click(within(form).getByRole('checkbox'));
    await user.type(within(form).getByRole('textbox', { name: 'Note' }), 'Paid late fee');
    await user.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(write).toHaveBeenCalledWith(id(1), expect.any(Number), { need: 'auto', status: 'filed', filedOn: '2026-10-05', arn: 'AA270425123456Z', reconciliationFiled: true, note: 'Paid late fee', expectedVersion: 3 }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('offers no update to someone who may not make it', async () => {
    read.mockResolvedValue(board(ROWS, { edit: true, file: false }));
    renderPage();
    expect(await screen.findByRole('button', { name: 'Update Asha Traders' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Update Chetan Mills' })).not.toBeInTheDocument();
  });

  it('asks for a firm, and calls nothing, when none is chosen', () => {
    useSessionStore.setState({ actingContext: null, resolvedContext: null });
    renderPage();
    expect(screen.getByText('Choose a CA firm')).toBeInTheDocument();
    expect(read).not.toHaveBeenCalled();
  });
});
