import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ItrPackPage } from './ItrPackPage.js';
import { renderPage } from '../../shared/testing/renderPage.js';
import { FY_ID, NEXT_FY_ID, packInfo, signIn, stubApi, years } from '../../shared/testing/yearEndFixtures.js';

const YEARS = 'GET /accounting/financial-years';
const INFO = 'GET /reports/itr-pack';
const EXPORT = 'POST /reports/itr-pack/export';

describe('ItrPackPage', () => {
  beforeEach(() => {
    signIn(['reports.view', 'reports.export', 'accounting.view', 'accounting.approve']);
    // jsdom has no object URLs, and following a download link is not implemented.
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:test', revokeObjectURL: () => undefined }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('opens on the latest closed year and downloads only after the confirmation', async () => {
    const calls = stubApi({
      [YEARS]: () => years,
      [INFO]: () => packInfo(),
      [EXPORT]: () => new Response('PK', { status: 200, headers: { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="a.xlsx"' } }),
    });
    const user = userEvent.setup();
    await renderPage(<ItrPackPage />, '/reports/itr-pack', '/reports/itr-pack');

    expect(await screen.findByText(/Final: year closed on/)).toBeInTheDocument();
    expect(calls.some((c) => c.url.includes(`financialYearId=${FY_ID}`))).toBe(true);
    expect(screen.getByText("You don't have access to this data.")).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Download workbook' }));
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Demo Traders');
    await user.click(within(dialog).getByRole('button', { name: /download/i }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ financialYearId: FY_ID, sections: ['cover', 'balance_sheet'], confirmed: true }),
    );
  });

  it('will not download a workbook with nothing in it', async () => {
    stubApi({ [YEARS]: () => years, [INFO]: () => packInfo() });
    const user = userEvent.setup();
    await renderPage(<ItrPackPage />, '/reports/itr-pack', '/reports/itr-pack');
    await user.click(await screen.findByRole('checkbox', { name: 'Balance sheet' }));
    expect(screen.getByRole('button', { name: 'Download workbook' })).toBeDisabled();
    expect(screen.getByText('Tick at least one sheet to download.')).toBeInTheDocument();
  });

  it('warns that an open year is provisional and links to closing it', async () => {
    const open = years[0];
    stubApi({ [YEARS]: () => years, [INFO]: () => packInfo({ provisional: true, financialYear: { id: NEXT_FY_ID, label: open?.label ?? '', startDate: '2026-04-01', endDate: '2027-03-31' } }) });
    await renderPage(<ItrPackPage />, '/reports/itr-pack', `/reports/itr-pack?financialYearId=${NEXT_FY_ID}`);
    expect(await screen.findByText('Provisional: this year is not closed')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Close the year' })).toHaveAttribute('href', `/accounting/year-end/${NEXT_FY_ID}`);
  });
});
