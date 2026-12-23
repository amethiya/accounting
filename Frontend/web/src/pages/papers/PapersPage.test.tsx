import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PapersPage } from './PapersPage.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { paper, paperList, papersSummary } from '../../shared/testing/customerPortalFixtures.js';
import { ID, asDesktop, stubRequests } from '../../shared/testing/practiceClientFixtures.js';
import { renderPage } from '../../shared/testing/renderPage.js';
import { signIn } from '../../shared/testing/yearEndFixtures.js';

const routes = {
  'GET /portal/summary': () => papersSummary(),
  'GET /portal/uploads': () => paperList([paper(1), paper(2, { status: 'resend', statusReason: 'The photo is not clear.', kind: 'expense', fileName: 'fuel.jpg', contentType: 'image/jpeg' })]),
};

const as = (scopeType: 'company' | 'ca_firm') => useSessionStore.setState({ via: { scopeType, scopeId: ID(50), name: 'Patel Stores' } as never });

describe('PapersPage', () => {
  beforeEach(() => asDesktop());
  afterEach(() => vi.unstubAllGlobals());

  it('lets a customer pick a type and a month, and sends the files with them', async () => {
    const user = userEvent.setup();
    signIn(['portal.view', 'portal.create']);
    as('company');
    const sent = stubRequests({ ...routes, 'POST /portal/uploads': () => ({ files: [paper(3)], duplicates: [] }) });
    await renderPage(<PapersPage />, '/papers', '/papers');

    expect(await screen.findByText('The photo is not clear.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Mark as done/ })).not.toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Send papers' })[0]!);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Sharma & Co gets them straight away.')).toBeInTheDocument();

    const input = dialog.querySelector<HTMLInputElement>('input[type="file"][multiple]')!;
    await user.upload(input, new File(['x'], 'nov.pdf', { type: 'application/pdf' }));
    await user.click(within(dialog).getByRole('button', { name: 'Send 1 file' }));
    expect(await within(dialog).findByText('Choose what you are sending.')).toBeInTheDocument();
    expect(sent.some((r) => r.method === 'POST')).toBe(false);

    await user.click(within(dialog).getByRole('radio', { name: /Purchase bills/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Send 1 file' }));
    await waitFor(() => expect(sent.some((r) => r.method === 'POST')).toBe(true));
    const form = sent.find((r) => r.method === 'POST')!.form!;
    expect(form.get('kind')).toBe('purchase_bill');
    expect(form.get('period')).toMatch(/^\d{4}-\d{2}$/);
    expect((form.get('file') as File).name).toBe('nov.pdf');
  });

  it('refuses a file of a type nobody can open', async () => {
    const user = userEvent.setup({ applyAccept: false });
    signIn(['portal.view', 'portal.create']);
    as('company');
    stubRequests(routes);
    await renderPage(<PapersPage />, '/papers', '/papers');
    await user.click((await screen.findAllByRole('button', { name: 'Send papers' }))[0]!);
    const dialog = await screen.findByRole('dialog');
    await user.upload(dialog.querySelector<HTMLInputElement>('input[type="file"][multiple]')!, new File(['x'], 'virus.exe'));
    expect(await within(dialog).findByText("virus.exe is a type we can't take.")).toBeInTheDocument();
  });

  it('lets the accountant finish several papers together', async () => {
    const user = userEvent.setup();
    signIn(['portal.view', 'portal.create', 'portal.approve']);
    as('ca_firm');
    const fetched = stubRequests({ ...routes, 'POST /portal/uploads/status': () => ({ updated: 2 }) });
    await renderPage(<PapersPage />, '/papers', '/papers');
    await user.click(await screen.findByRole('checkbox', { name: 'Select bill-1.pdf' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select fuel.jpg' }));
    const bar = screen.getByText('2 papers selected').closest('[role="status"]') as HTMLElement;
    await user.click(within(bar).getByRole('button', { name: 'Mark as done' }));
    await waitFor(() => expect(fetched.some((r) => r.path.endsWith('/portal/uploads/status'))).toBe(true));
  });

  it('asks the server for the state in the address bar', async () => {
    signIn(['portal.view']);
    as('company');
    const sent = stubRequests(routes);
    await renderPage(<PapersPage />, '/papers', '/papers?show=resend&month=2026-11&kind=nonsense');
    await screen.findByText('fuel.jpg');
    const query = sent.find((r) => r.path.endsWith('/portal/uploads'))!.query;
    expect([query.get('status'), query.get('period'), query.get('kind')]).toEqual(['resend', '2026-11', null]);
  });

  it('opens the send window from a link, with the type and month filled in', async () => {
    signIn(['portal.view', 'portal.create']);
    as('company');
    stubRequests(routes);
    await renderPage(<PapersPage />, '/papers', '/papers?send=bank_statement&month=2026-11');
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('radio', { name: /Bank statements/ })).toBeChecked();
    expect(within(dialog).getByRole('combobox', { name: /month/i })).toHaveTextContent('November 2026');
  });
});
