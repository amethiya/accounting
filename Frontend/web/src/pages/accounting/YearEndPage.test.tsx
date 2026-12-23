import type { CarryForwardView, YearEndOverview } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { YearEndPage } from './YearEndPage.js';
import { renderPage } from '../../shared/testing/renderPage.js';
import { ASHA, FY_ID, RAVI, check, closedOverview, overview, signIn, stubApi } from '../../shared/testing/yearEndFixtures.js';

const ALL = ['accounting.view', 'accounting.approve', 'reports.view', 'reports.export'];
const READ = `GET /accounting/financial-years/${FY_ID}/year-end`;
const CLOSE = `POST /accounting/financial-years/${FY_ID}/close`;
const REOPEN = `POST /accounting/financial-years/${FY_ID}/reopen`;
const CARRY = `GET /accounting/financial-years/${FY_ID}/carry-forward`;

const carry: CarryForwardView = {
  financialYear: overview().financialYear,
  nextFinancialYear: { label: '2026-27', startDate: '2026-04-01', endDate: '2027-03-31' },
  matches: true,
  ledgersCompared: 9,
  differences: [],
  stock: { closing: '0.00', nextOpening: '0.00' },
};

const open = (step = '') => renderPage(<YearEndPage />, '/accounting/year-end/:fyId', `/accounting/year-end/${FY_ID}${step}`);
const next = () => screen.findByRole('button', { name: 'Continue' });

describe('YearEndPage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('does not go past the checklist while something must be fixed, even by a direct link', async () => {
    signIn(ALL);
    stubApi({ [READ]: () => overview({ canClose: false, checks: [check('vouchers_draft', 'blocker')] }) });
    await open('?step=3');
    expect(await screen.findByText('Vouchers not posted')).toBeInTheDocument();
    expect(await next()).toBeDisabled();
    expect(screen.getByText('Fix 1 item to continue.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close year' })).not.toBeInTheDocument();
  });

  it('closes a year: tick the warning, keep the shares, type the year, and see the result', async () => {
    signIn(ALL);
    let state: YearEndOverview = overview({ checks: [check('suspense_balance', 'warning')] });
    const calls = stubApi({
      [READ]: () => state,
      [CLOSE]: () => (state = closedOverview()),
      [CARRY]: () => carry,
    });
    const user = userEvent.setup();
    await open();

    expect(await next()).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: /reviewed/i }));
    await user.click(await next());
    expect(screen.getByTestId('where')).toHaveTextContent('step=2');
    await user.click(await next());

    // Profit: debit the appropriation ledger, credit the partners.
    const journal = await screen.findByRole('table', { name: 'Closing journal' });
    expect(within(journal).getByRole('row', { name: /Asha Capital/ })).toHaveTextContent('600.00');
    expect(within(journal).getByRole('row', { name: /Ravi Capital/ })).toHaveTextContent('400.00');

    const close = screen.getByRole('button', { name: 'Close year' });
    expect(close).toBeDisabled();
    await user.type(screen.getByRole('textbox', { name: /Type 2025-26 to confirm/ }), '2025-26');
    await user.click(close);

    expect(await screen.findByText('2025-26 is closed')).toBeInTheDocument();
    expect(await screen.findByText('Next year opens with the same balances')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'JV/25-26/0009' })).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      acknowledgeWarnings: ['suspense_balance'],
      expectedLockedThrough: null,
      appropriation: [
        { ledgerId: ASHA, sharePercent: '60.00' },
        { ledgerId: RAVI, sharePercent: '40.00' },
      ],
    });
  });

  it('stops at the shares until they add up to 100%', async () => {
    signIn(ALL);
    stubApi({ [READ]: () => overview() });
    const user = userEvent.setup();
    await open('?step=2');
    const share = await screen.findByRole('textbox', { name: 'Share of Asha Capital in percent' });
    await user.clear(share);
    await user.type(share, '50');
    expect(await next()).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('must add up to 100%');
  });

  it('sends the user back to the checklist when it changed in the meantime', async () => {
    signIn(ALL);
    stubApi({
      [READ]: () => overview(),
      [CLOSE]: () => new Response(JSON.stringify({ error: { code: 'BUSINESS_RULE_VIOLATION', reason: 'YEAR_END_BLOCKED', message: 'blocked' } }), { status: 409, headers: { 'Content-Type': 'application/json' } }),
    });
    const user = userEvent.setup();
    await open('?step=3');
    await user.type(await screen.findByRole('textbox', { name: /Type 2025-26 to confirm/ }), '2025-26');
    await user.click(screen.getByRole('button', { name: 'Close year' }));
    expect(await screen.findByText('The checklist changed since you read it. Look at it again.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Closing checklist' })).toBeInTheDocument();
  });

  it('tells a client that their accounting firm closes the year', async () => {
    signIn(ALL);
    stubApi({ [READ]: () => overview({ practiceControlled: true }) });
    await open('?step=3');
    expect(await screen.findByText(/Your accounting firm closes these books/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close year' })).not.toBeInTheDocument();
  });

  it('reopens a closed year only with a long enough reason', async () => {
    signIn(ALL);
    let state = closedOverview();
    const calls = stubApi({ [READ]: () => state, [CARRY]: () => carry, [REOPEN]: () => (state = overview()) });
    const user = userEvent.setup();
    await open();
    await user.click(await screen.findByRole('button', { name: 'Reopen' }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Reopen' });
    await user.type(within(dialog).getByRole('textbox'), 'short');
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByRole('textbox'), ' but now long enough');
    await user.click(confirm);
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ reason: 'short but now long enough' }));
    expect(await screen.findByRole('heading', { name: 'Closing checklist' })).toBeInTheDocument();
  });

  it('hides reopening and profit figures from a role without them', async () => {
    signIn(['accounting.view']);
    const o = closedOverview();
    stubApi({ [READ]: () => ({ ...o, result: null, closing: { ...o.closing, netProfit: null, closingStock: null } }) });
    await open();
    expect(await screen.findByText('Hidden for your role')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reopen' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Export ITR working papers' })).not.toBeInTheDocument();
  });
});
