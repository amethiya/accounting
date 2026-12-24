import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PracticeOverviewPage } from './PracticeOverviewPage.js';
import { FIRM_CONTEXT, FIRM_ID, ID, alpha, asDesktop, beta, stubRequests, summary } from '../../shared/testing/practiceClientFixtures.js';
import type { SentRequest } from '../../shared/testing/practiceClientFixtures.js';
import { renderPage } from '../../shared/testing/renderPage.js';
import { signIn } from '../../shared/testing/yearEndFixtures.js';

const SUMMARY = 'GET /practice/clients/summary';
/** The page also asks other things, such as whether AI help is on. */
const firstSummary = (sent: ReturnType<typeof stubRequests>) => sent.find((r) => `${r.method} ${r.path}` === SUMMARY);
const ALL = ['company.view', 'tasks.view', 'statement.view', 'statement.create', 'exports.export'];
const open = (query = '') => renderPage(<PracticeOverviewPage />, '/practice/overview', `/practice/overview${query}`);
const summaries = (sent: SentRequest[]) => sent.filter((r) => r.path === '/practice/clients/summary');
const rowOf = async (name: string) => (await screen.findByText(name)).closest('tr') as HTMLTableRowElement;
const tile = (label: string) => screen.getAllByRole('button').find((b) => b.textContent?.startsWith(label)) as HTMLElement;

describe('PracticeOverviewPage', () => {
  beforeEach(asDesktop);
  afterEach(() => vi.unstubAllGlobals());

  it("shows the state of every kind of work in one row, with links to that client's items", async () => {
    signIn(ALL, FIRM_CONTEXT);
    const sent = stubRequests({ [SUMMARY]: () => summary([alpha, beta]) });
    await open();
    const row = within(await rowOf('Alpha Traders'));
    expect(row.getByText('Needs attention')).toBeInTheDocument();
    expect(row.getByText('2 overdue tasks · GST return overdue')).toBeInTheDocument();
    expect(row.getByRole('link', { name: 'Alpha Traders: 3 to review' })).toHaveAttribute('href', `/practice/review?client=${ID(1)}`);
    expect(row.getByRole('link', { name: 'Alpha Traders: 2 open requests' })).toHaveAttribute('href', `/practice/requests?client=${ID(1)}&waitingOn=all`);
    expect(row.getByRole('link', { name: 'Alpha Traders: 4 open tasks' })).toHaveAttribute('href', `/practice/tasks?client=${ID(1)}`);
    expect(row.getByText('Filed on 10-12-2026')).toBeInTheDocument();
    expect(row.getByText('Was due 20-12-2026')).toBeInTheDocument();
    expect(row.getByText('Up to 30-11-2026')).toBeInTheDocument();
    expect(row.getByText('1 account without any')).toBeInTheDocument();
    expect(row.getByText('Not closed')).toBeInTheDocument();
    expect(row.getByText('Meera Shah')).toBeInTheDocument();
    expect(firstSummary(sent)?.headers['X-Scope']).toBe(`ca_firm:${FIRM_ID}`);
  });

  it('shows a dash, never a zero, for what the caller may not see', async () => {
    signIn(['company.view'], FIRM_CONTEXT);
    stubRequests({ [SUMMARY]: () => summary([beta]) });
    await open();
    const row = within(await rowOf('Beta Stores'));
    // Requests, tasks, both returns, statements and last activity.
    expect(row.getAllByText('—')).toHaveLength(6);
    expect(row.getByText('No GSTIN')).toBeInTheDocument();
    expect(row.getByText('No one')).toBeInTheDocument();
    for (const hidden of ['Open requests', 'Tasks late', 'Statements to fix']) expect(tile(hidden)).toBeUndefined();
    expect(screen.queryByRole('link', { name: 'Upload bank statements' })).not.toBeInTheDocument();
  });

  it.each([
    ['Needs attention', 'attention'],
    ['GST return late', 'gst_overdue'],
    ['Tasks late', 'tasks_overdue'],
    ['To review', 'review'],
    ['Open requests', 'requests'],
    ['Statements to fix', 'statements_attention'],
  ])('the %s tile lists those clients, and a second click shows everyone', async (label, filter) => {
    signIn(ALL, FIRM_CONTEXT);
    const sent = stubRequests({ [SUMMARY]: () => summary([alpha, beta]) });
    const user = userEvent.setup();
    await open();
    await rowOf('Alpha Traders');
    await user.click(tile(label));
    await waitFor(() => expect(summaries(sent).at(-1)?.query.get('show')).toBe(filter));
    expect(screen.getByTestId('where')).toHaveTextContent(`show=${filter}`);
    await user.click(tile(label));
    await waitFor(() => expect(screen.getByTestId('where')).not.toHaveTextContent('show='));
  });

  it('keeps the filter, order and search of a link, and ignores a filter that does not exist', async () => {
    signIn(ALL, FIRM_CONTEXT);
    const sent = stubRequests({ [SUMMARY]: () => summary([alpha]) });
    await open('?show=year_open&order=name&search=alp');
    await rowOf('Alpha Traders');
    expect(Object.fromEntries(firstSummary(sent)?.query ?? [])).toMatchObject({ show: 'year_open', sort: 'name', search: 'alp' });
  });

  it('ignores a filter that does not exist', async () => {
    signIn(ALL, FIRM_CONTEXT);
    const sent = stubRequests({ [SUMMARY]: () => summary([alpha]) });
    await open('?show=nonsense');
    await rowOf('Alpha Traders');
    expect(firstSummary(sent)?.query.has('show')).toBe(false);
  });

  it("exports one client's books with that client named, and stays on the firm's screen", async () => {
    signIn(ALL, FIRM_CONTEXT);
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const sent = stubRequests({ [SUMMARY]: () => summary([alpha, beta]), 'GET /exports/books': () => new Response('<xml/>', { status: 200 }) });
    const user = userEvent.setup();
    await open();
    await rowOf('Beta Stores');
    await user.click(screen.getByRole('button', { name: 'More for Beta Stores' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Export data' }));
    const sheet = within(await screen.findByRole('dialog'));
    expect(sheet.getByText('Beta Stores')).toBeInTheDocument();
    await user.click(sheet.getByRole('button', { name: 'Download' }));
    await waitFor(() => expect(sent.some((r) => r.path === '/exports/books')).toBe(true));
    const request = sent.find((r) => r.path === '/exports/books');
    expect(request?.headers['X-Company-Id']).toBe(ID(2));
    expect(request?.headers).not.toHaveProperty('X-Scope');
    // This client's year starts in January.
    expect(request?.query.get('from')).toMatch(/-01-01$/);
    expect(screen.getByTestId('where')).toHaveTextContent('/practice/overview');
  });

  it('offers no export without the right to export', async () => {
    signIn(['company.view'], FIRM_CONTEXT);
    stubRequests({ [SUMMARY]: () => summary([alpha]) });
    const user = userEvent.setup();
    await open();
    await rowOf('Alpha Traders');
    await user.click(screen.getByRole('button', { name: 'More for Alpha Traders' }));
    expect(await screen.findByRole('menuitem', { name: 'Open GST' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Export data' })).not.toBeInTheDocument();
  });

  it('does not open the client when Enter is pressed on a link inside its row', async () => {
    signIn(ALL, FIRM_CONTEXT);
    const sent = stubRequests({ [SUMMARY]: () => summary([alpha]) });
    await open();
    const link = await screen.findByRole('link', { name: 'Alpha Traders: 4 open tasks' });
    fireEvent.keyDown(link, { key: 'Enter' });
    expect(sent.some((r) => r.path.endsWith('/switch'))).toBe(false);
  });

  it('tells a staff member without clients whom to ask', async () => {
    signIn(['company.view'], FIRM_CONTEXT);
    stubRequests({ [SUMMARY]: () => summary([], { clients: 0, visibility: 'assigned' }) });
    await open();
    expect(await screen.findByText('No clients assigned to you')).toBeInTheDocument();
  });

  it('asks a user outside a firm to choose one, and sends nothing', async () => {
    signIn(ALL);
    const sent = stubRequests({ [SUMMARY]: () => summary([]) });
    await open();
    expect(await screen.findByText('Choose a CA firm')).toBeInTheDocument();
    expect(sent).toHaveLength(0);
  });
});
