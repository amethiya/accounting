import type { PracticeGstStatusResponse, PracticeGstStatusRow } from '@books/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { PracticeGstPage } from './PracticeGstPage.js';
import * as gstApi from '../../shared/api/gst.js';
import * as practiceApi from '../../shared/api/practice.js';
import { i18n } from '../../shared/i18n/index.js';
import enCommon from '../../shared/i18n/locales/en/common.json';
import enEnums from '../../shared/i18n/locales/en/enums.json';
import enGst from '../../shared/i18n/locales/en/gst.json';
import { useSessionStore } from '../../shared/model/session.store.js';
import { TestProviders } from '../../shared/testing/renderTestUtils.js';
import { resetSessionForTest } from '../../shared/testing/sessionTestUtils.js';

/** T-1915: the board shows each client's returns, its tiles filter it, and a row opens that client's GST page. */

const FIRM = '11111111-1111-4111-8111-111111111111';
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

const ROWS: PracticeGstStatusRow[] = [
  {
    company: { id: id(1), name: 'Asha Traders', gstin: '27AAAPA1234A1Z5', stateCode: '27' },
    registered: true, frequency: 'monthly', period: '2026-08', lastActivityAt: null,
    gstr1: { status: 'filed', filedOn: '2026-09-10', due: '2026-09-11', overdue: false },
    gstr3b: { status: 'open', filedOn: null, due: '2026-09-20', overdue: true },
  },
  {
    company: { id: id(2), name: 'Bela Stores', gstin: null, stateCode: null },
    registered: false, frequency: 'monthly', period: '2026-08', lastActivityAt: null, gstr1: null, gstr3b: null,
  },
];
const board = (data: PracticeGstStatusRow[]): PracticeGstStatusResponse => ({
  data, page: 1, pageSize: 50, total: data.length, totalPages: 1,
  summary: { clients: 2, gstr1Filed: 1, gstr3bFiled: 0, pending: 1, overdue: 1, notRegistered: 1 },
});

const getStatus = vi.spyOn(gstApi, 'getPracticeGstStatus');

function Where() {
  const { pathname, search } = useLocation();
  return <output data-testid="where">{pathname + search}</output>;
}

function renderPage(url = '/practice/gst?period=2026-08') {
  render(
    <I18nextProvider i18n={i18n}><TestProviders>
      <MemoryRouter initialEntries={[url]}>
        <PracticeGstPage />
        <Where />
      </MemoryRouter>
    </TestProviders></I18nextProvider>,
  );
  return userEvent.setup();
}

const where = () => screen.getByTestId('where').textContent;
const lastParams = () => getStatus.mock.calls[getStatus.mock.calls.length - 1]?.[1];

beforeAll(async () => {
  if (!i18n.isInitialized) await i18n.init({ lng: 'en', fallbackLng: 'en', resources: {}, interpolation: { escapeValue: false } });
  for (const [ns, bundle] of Object.entries({ gst: enGst, common: enCommon, enums: enEnums })) i18n.addResourceBundle('en', ns, bundle, true, true);
  await i18n.changeLanguage('en');
});

beforeEach(() => {
  // The desktop table; jsdom has no matchMedia.
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }));
  resetSessionForTest();
  useSessionStore.setState({
    status: 'authenticated',
    permissions: ['company.view'],
    actingContext: { kind: 'scope', scopeType: 'ca_firm', scopeId: FIRM },
    contextStatus: 'ready',
  });
  getStatus.mockReset().mockResolvedValue(board(ROWS));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('PracticeGstPage', () => {
  it('shows who filed, who is late and who has no GSTIN', async () => {
    renderPage();
    const late = (await screen.findByText('Asha Traders')).closest('tr')!;
    expect(within(late).getByText('Filed on 10-09-2026')).toBeInTheDocument();
    expect(within(late).getByText('Was due 20-09-2026')).toBeInTheDocument();
    const none = screen.getByText('Bela Stores').closest('tr')!;
    expect(within(none).getByRole('button', { name: 'Open client' })).toBeInTheDocument();
    expect(within(none).queryByRole('button', { name: 'Open GST' })).not.toBeInTheDocument();
    expect(getStatus).toHaveBeenCalledWith(FIRM, { period: '2026-08', page: 1, pageSize: 50 }, expect.anything());
  });

  it.each([
    ['Overdue', 'overdue'],
    ['Still to file', 'unfiled'],
    ['GSTR-1 filed', 'gstr1_filed'],
    ['GSTR-3B filed', 'gstr3b_filed'],
    ['No GSTIN', 'not_registered'],
  ])('the %s tile filters the list, and a second click clears it', async (label, filter) => {
    const user = renderPage();
    await screen.findByText('Asha Traders');
    const tile = () => screen.getAllByRole('button').find((b) => b.textContent?.startsWith(label))!;
    await user.click(tile());
    await waitFor(() => expect(lastParams()).toMatchObject({ status: filter, period: '2026-08' }));
    expect(where()).toContain(`status=${filter}`);
    await user.click(tile());
    await waitFor(() => expect(where()).not.toContain('status='));
  });

  it('restores the month, filter and search from the URL', async () => {
    renderPage('/practice/gst?period=2026-07&status=overdue&search=asha');
    await screen.findByText('Asha Traders');
    expect(lastParams()).toMatchObject({ period: '2026-07', status: 'overdue', search: 'asha' });
  });

  it('falls back to a valid month and no filter for a bad URL', async () => {
    renderPage('/practice/gst?period=2026-Q1&status=nonsense');
    await screen.findByText('Asha Traders');
    expect(lastParams()?.period).toMatch(/^\d{4}-\d{2}$/);
    expect(lastParams()).not.toHaveProperty('status');
  });

  it("switches into the client and lands on its GST page for the row's period", async () => {
    const switchCompany = vi.spyOn(practiceApi, 'switchCompany').mockResolvedValue({} as never);
    vi.spyOn(practiceApi, 'getMyPermissions').mockResolvedValue({ permissions: ['gst.view'], via: null, companyId: id(1), scope: null } as never);
    const user = renderPage();
    await user.click(await screen.findByRole('button', { name: 'Open GST' }));
    await waitFor(() => expect(where()).toBe('/gst?period=2026-08'));
    expect(switchCompany).toHaveBeenCalledWith(id(1));
    expect(useSessionStore.getState().actingContext).toEqual({ kind: 'company', companyId: id(1) });
  });

  it('offers to clear the filters when nothing matches', async () => {
    getStatus.mockResolvedValue(board([]));
    const user = renderPage('/practice/gst?period=2026-08&status=overdue');
    expect(await screen.findByText('No clients match these filters')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(where()).toBe('/practice/gst?period=2026-08'));
  });

  it('asks for a firm, and calls nothing, when no CA firm is selected', () => {
    useSessionStore.setState({ actingContext: null, resolvedContext: null });
    renderPage();
    expect(screen.getByText('Choose a CA firm')).toBeInTheDocument();
    expect(getStatus).not.toHaveBeenCalled();
  });
});
