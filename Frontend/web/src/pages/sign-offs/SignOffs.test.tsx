import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PracticeSignOffsPage } from './PracticeSignOffsPage.js';
import { SignOffPage } from './SignOffPage.js';
import { SignOffsPage } from './SignOffsPage.js';
import { FIRM_CONTEXT, ID, asDesktop, stubRequests } from '../../shared/testing/practiceClientFixtures.js';
import { renderPage } from '../../shared/testing/renderPage.js';
import { bodySent, signOff, signOffDetail, signOffList } from '../../shared/testing/signOffFixtures.js';
import { signIn } from '../../shared/testing/yearEndFixtures.js';

const ONE = `/sign-offs/${ID(1)}`;
const openOne = () => renderPage(<SignOffPage />, '/sign-offs/:id', ONE);

describe('sign-off', () => {
  beforeEach(() => asDesktop());
  afterEach(() => vi.unstubAllGlobals());

  it('lets the customer approve only after ticking that they read the figures', async () => {
    const user = userEvent.setup();
    signIn(['portal.edit']);
    let status: 'waiting' | 'approved' = 'waiting';
    stubRequests({
      [`GET ${ONE}`]: () => (status === 'waiting' ? signOffDetail() : signOffDetail({ status, decidedByName: 'Ramesh Patel', decidedAt: '2026-12-15T06:00:00.000Z', can: { decide: false, cancel: false, askAgain: false } })),
      [`POST ${ONE}/approve`]: () => {
        status = 'approved';
        return signOffDetail({ status });
      },
    });
    await openOne();
    expect(await screen.findByText('Please look at the tax to pay.')).toBeInTheDocument();
    const approve = screen.getByRole('button', { name: 'Approve these figures' });
    expect(approve).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: /I have read these figures/ }));
    await user.click(approve);
    expect(await screen.findByText(/Approved by Ramesh Patel on/)).toBeInTheDocument();
    expect(bodySent(vi.mocked(fetch), 'POST', '/approve')).toEqual({ checked: true });
    expect(screen.queryByRole('button', { name: 'Approve these figures' })).not.toBeInTheDocument();
  });

  it('sends back what is wrong', async () => {
    const user = userEvent.setup();
    signIn(['portal.edit']);
    stubRequests({ [`GET ${ONE}`]: () => signOffDetail(), [`POST ${ONE}/ask-changes`]: () => signOffDetail({ status: 'changes_asked' }) });
    await openOne();
    await user.click(await screen.findByRole('button', { name: 'Something is wrong' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('textbox'), 'One sale is counted twice');
    await user.click(within(dialog).getByRole('button', { name: 'Send to the accountant' }));
    await waitFor(() => expect(bodySent(vi.mocked(fetch), 'POST', '/ask-changes')).toEqual({ note: 'One sale is counted twice' }));
  });

  it('says plainly when the figures changed after the approval, and lets the accountant send new ones', async () => {
    const user = userEvent.setup();
    signIn(['portal.edit', 'portal.approve']);
    stubRequests({
      [`GET ${ONE}`]: () => signOffDetail({ status: 'outdated', approvalVoid: true, decidedByName: 'Ramesh Patel', decidedAt: '2026-12-15T06:00:00.000Z', can: { decide: false, cancel: false, askAgain: true } }),
      'GET /sign-offs/choices': () => ({ years: [], gstPeriods: ['2026-11', '2026-10'] }),
      'GET /sign-offs/preview': () => ({ figures: signOffDetail().figures, dateFrom: '2026-11-01', dateTo: '2026-11-30' }),
      'POST /sign-offs': () => signOffDetail({ id: ID(2) }),
    });
    await openOne();
    expect(await screen.findByText(/but the figures changed afterwards, so this approval no longer counts/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send the figures again' }));
    const dialog = await screen.findByRole('dialog');
    const send = within(dialog).getByRole('button', { name: 'Send' });
    await waitFor(() => expect(send).toBeEnabled());
    await user.click(send);
    await waitFor(() => expect(bodySent(vi.mocked(fetch), 'POST', '/sign-offs')).toEqual({ kind: 'gstr3b', period: '2026-11' }));
  });

  it('lists them for the customer, without a way to send', async () => {
    signIn(['portal.edit']);
    stubRequests({ 'GET /sign-offs': () => signOffList([signOff(1)]) });
    await renderPage(<SignOffsPage />, '/sign-offs', '/sign-offs');
    expect(await screen.findByText(/GSTR-3B, Nov/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send figures for approval' })).not.toBeInTheDocument();
  });

  it('names the customer in the firm list and filters by how they stand', async () => {
    const user = userEvent.setup();
    signIn(['portal.edit', 'portal.approve'], FIRM_CONTEXT);
    const sent = stubRequests({ 'GET /practice/sign-offs': () => signOffList([signOff(1)], true) });
    await renderPage(<PracticeSignOffsPage />, '/practice/sign-offs', '/practice/sign-offs');
    expect(await screen.findByText('Patel Stores')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send figures for approval' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Ready to file/ }));
    await waitFor(() => expect(sent.some((r) => r.query.get('status') === 'approved')).toBe(true));
  });
});
