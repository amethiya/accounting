import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { BookImportPage } from './BookImportPage.js';
import { BookImportsPage } from './BookImportsPage.js';
import { TEST_IMPORT_ID, testAnalysis, testImport, testSheet } from '../../entities/book-import/testing/fixtures.js';
import { ACCOUNTING_NAMESPACES, BOOK_IMPORT_NAMESPACES, i18n, initI18n } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { TestProviders } from '../../shared/testing/renderTestUtils.js';
import { TEST_USER, jsonResponse, resetSessionForTest } from '../../shared/testing/sessionTestUtils.js';
import { TEST_BRAND } from '../../shared/testing/testBrand.js';
import { BooksExportPage } from '../books-export/BooksExportPage.js';

/** T-2103: the screens that bring books in and take them out, against a stand-in for the API. */
const ALL = ['imports.view', 'imports.create', 'imports.edit', 'accounting.view', 'accounting.approve', 'accounting.delete', 'exports.export'];

interface Call {
  method: string;
  path: string;
  body: unknown;
}
let calls: Call[];

/** Answers by `METHOD /path` (without the query); a function sees how often it was asked. */
function serve(routes: Record<string, unknown | ((n: number) => unknown)>) {
  const seen = new Map<string, number>();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      const path = url.pathname.replace(/^.*\/api\/v1/, '');
      const method = init?.method ?? 'GET';
      calls.push({ method, path: path + url.search, body: typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body });
      const key = `${method} ${path}`;
      if (!(key in routes)) return jsonResponse(404, { error: { code: 'NOT_FOUND', message: key } });
      const n = (seen.get(key) ?? 0) + 1;
      seen.set(key, n);
      const answer = routes[key];
      const value: unknown = typeof answer === 'function' ? (answer as (n: number) => unknown)(n) : answer;
      return value instanceof Response ? value : jsonResponse(200, value);
    }),
  );
}

const ONE = `/imports/books/${TEST_IMPORT_ID}`;
const page = (data: unknown[]) => ({ data, page: 1, pageSize: 25, total: data.length, totalPages: 1 });

function open(path: string, permissions: string[] = ALL) {
  useSessionStore.setState({ status: 'authenticated', accessToken: 'token', user: TEST_USER, permissions, activeCompanyId: 'company-1' });
  render(
    <I18nextProvider i18n={i18n}>
      <TestProviders>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/import-books" element={<BookImportsPage purpose="books" />} />
            <Route path="/import-books/:id" element={<BookImportPage purpose="books" />} />
            <Route path="/export-books" element={<BooksExportPage />} />
          </Routes>
        </MemoryRouter>
      </TestProviders>
    </I18nextProvider>,
  );
}

beforeAll(async () => {
  await initI18n({ brand: TEST_BRAND });
  await i18n.loadNamespaces([...BOOK_IMPORT_NAMESPACES, ...ACCOUNTING_NAMESPACES]);
});
beforeEach(() => {
  calls = [];
  resetSessionForTest();
});
afterEach(() => vi.unstubAllGlobals());

describe('uploading old books', () => {
  it('sends the chosen files in one request and opens the import', async () => {
    const user = userEvent.setup();
    serve({
      'GET /imports/books': page([]),
      'POST /imports/books': jsonResponse(202, testImport({ status: 'queued', analysis: null })),
      [`GET ${ONE}`]: testImport({ status: 'reading', analysis: null }),
    });
    open('/import-books');
    expect(await screen.findByText('No books brought in yet')).toBeInTheDocument();

    await user.upload(screen.getByLabelText('Choose files to bring in'), [new File(['<a/>'], 'Master.xml'), new File(['<a/>'], 'DayBook.xml')]);
    expect(await screen.findByText('Reading your files')).toBeInTheDocument();
    const sent = calls.find((c) => c.method === 'POST')!.body as FormData;
    expect(sent.getAll('file').map((f) => (f as File).name)).toEqual(['Master.xml', 'DayBook.xml']);
  });

  it('refuses a mix of Tally files and spreadsheets without sending them', async () => {
    const user = userEvent.setup();
    serve({ 'GET /imports/books': page([]) });
    open('/import-books');
    await user.upload(await screen.findByLabelText('Choose files to bring in'), [new File(['a'], 'Master.xml'), new File(['a'], 'entries.csv')]);
    expect(await screen.findByRole('alert')).toHaveTextContent('Bring in Tally files and spreadsheets separately.');
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('shows how to export from the chosen software', async () => {
    const user = userEvent.setup();
    serve({ 'GET /imports/books': page([]) });
    open('/import-books');
    expect(await screen.findByText(/choose Masters/)).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'BUSY' }));
    expect(screen.getByText(/open Administration/)).toBeInTheDocument();
  });

  it('offers no upload to someone who may only look', async () => {
    serve({ 'GET /imports/books': page([testImport()]) });
    open('/import-books', ['imports.view']);
    expect(await screen.findByRole('link', { name: 'Master.xml' })).toHaveAttribute('href', `/import-books/${TEST_IMPORT_ID}`);
    expect(screen.queryByLabelText('Choose files to bring in')).not.toBeInTheDocument();
  });
});

describe('checking and confirming', () => {
  it('shows the totals and confirms with the version on screen', async () => {
    const user = userEvent.setup();
    serve({
      [`GET ${ONE}`]: (n: number) => (n === 1 ? testImport() : testImport({ status: 'importing', version: 4, progressDone: 10, progressTotal: 40 })),
      [`GET ${ONE}/rows`]: page([]),
      [`POST ${ONE}/confirm`]: jsonResponse(202, testImport({ status: 'import_queued', version: 4 })),
    });
    open(`/import-books/${TEST_IMPORT_ID}`);
    expect(await screen.findByText('From Asha Traders')).toBeInTheDocument();
    expect(screen.getByText('Total of all entries').nextElementSibling).toHaveTextContent('1,18,000.00');

    await user.click(screen.getByRole('button', { name: 'Bring in my books' }));
    expect(await screen.findByText('10 of 40')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({ expectedVersion: 3, leaveOutProblems: false, asDrafts: false });
  });

  it('holds the last step until the person agrees to leave out rows with problems', async () => {
    const user = userEvent.setup();
    const analysis = testAnalysis({ notices: [{ code: 'OPENINGS_DIFFER', params: { debit: '100.00', credit: '90.00', difference: '10.00' } }] });
    analysis.counts.entry.errors = 2;
    serve({
      [`GET ${ONE}`]: testImport({ analysis }),
      [`GET ${ONE}/rows`]: page([
        {
          id: '2b7c0a52-6d0c-4a83-9f0e-1f2f3a4b5c6d',
          kind: 'entry',
          title: 'Sales 14',
          detail: 'Sales',
          date: '2025-05-02',
          amount: '500.00',
          side: null,
          action: 'skip',
          issues: [{ code: 'ENTRY_UNBALANCED', severity: 'error', params: { difference: '10.00' } }],
          targetId: null,
          lines: [],
          items: [],
        },
      ]),
      [`POST ${ONE}/confirm`]: jsonResponse(202, testImport({ status: 'import_queued', version: 4 })),
    });
    open(`/import-books/${TEST_IMPORT_ID}`);
    expect(await screen.findByText(/Debit and credit differ by .*10\.00/)).toBeInTheDocument();
    expect(calls.some((c) => c.path.includes('kind=entry&show=errors'))).toBe(true);
    expect(screen.getByText(/The opening balances do not add up/)).toBeInTheDocument();

    const go = screen.getByRole('button', { name: 'Bring in my books' });
    expect(go).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: /Leave out 2 rows/ }));
    expect(go).toBeEnabled();
    await user.click(go);
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ expectedVersion: 3, leaveOutProblems: true, asDrafts: false }));
  });

  it('leaves the last step to someone who can approve entries', async () => {
    serve({ [`GET ${ONE}`]: testImport(), [`GET ${ONE}/rows`]: page([]) });
    open(`/import-books/${TEST_IMPORT_ID}`, ['imports.view', 'imports.edit']);
    expect(await screen.findByText(/Someone who can approve accounting entries/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Bring in my books' })).not.toBeInTheDocument();
  });

  it('says why the last try failed', async () => {
    serve({ [`GET ${ONE}`]: testImport({ errorCode: 'IMPORT_OUT_OF_DATE' }), [`GET ${ONE}/rows`]: page([]) });
    open(`/import-books/${TEST_IMPORT_ID}`);
    expect(await screen.findByText(/Your books changed after this preview was made/)).toBeInTheDocument();
  });
});

describe('answering questions', () => {
  it('asks first, and saves an option together with the earlier answers', async () => {
    const user = userEvent.setup();
    const analysis = testAnalysis({
      blockers: ['GROUPS_NEED_MATCHING'],
      groupsToMatch: [
        { key: 'staff', name: 'Staff Dues', count: 3, chosen: 'indirect_expenses' },
        { key: 'misc', name: 'Misc Heads', count: 1, chosen: null },
      ],
    });
    serve({ [`GET ${ONE}`]: testImport({ analysis }), [`PUT ${ONE}/mapping`]: jsonResponse(202, testImport({ status: 'queued', version: 4, analysis: null })) });
    open(`/import-books/${TEST_IMPORT_ID}`);
    expect(await screen.findByText('Misc Heads')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Bring in my books' })).not.toBeInTheDocument();
    expect(screen.getByText('1 answer left')).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'Entries' }));
    await user.click(screen.getByRole('button', { name: 'Save answers and check again' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    expect(calls.find((c) => c.method === 'PUT')!.body).toMatchObject({ expectedVersion: 3, mapping: { includeEntries: false, groups: { staff: 'indirect_expenses' } } });
  });

  it('shows the first rows of a sheet and what is still needed', async () => {
    serve({
      [`GET ${ONE}`]: testImport({ source: 'spreadsheet', analysis: testAnalysis({ blockers: ['SHEETS_NEED_MATCHING'], sheets: [testSheet({ columns: { name: 0 }, missing: ['group'] })] }) }),
    });
    open(`/import-books/${TEST_IMPORT_ID}`);
    const sheet = await screen.findByRole('region', { name: 'accounts.xlsx: Sheet1' });
    expect(within(sheet).getByText('Still needed: Group')).toBeInTheDocument();
    expect(within(sheet).getByRole('cell', { name: 'Sundry Debtors' })).toBeInTheDocument();
  });
});

describe('after the import', () => {
  const done = testImport({ status: 'completed', version: 6, result: { groups: 1, accounts: 10, items: 4, entries: 38, leftOut: 2 }, completedAt: '2026-04-02T06:05:00.000Z' });

  it('shows what came in and takes it back out with a reason', async () => {
    const user = userEvent.setup();
    serve({ [`GET ${ONE}`]: done, [`GET ${ONE}/rows`]: page([]), [`POST ${ONE}/undo`]: jsonResponse(202, { ...done, status: 'undo_queued', version: 7 }) });
    open(`/import-books/${TEST_IMPORT_ID}`);
    expect(await screen.findByText('Your old books are in')).toBeInTheDocument();
    expect(screen.getByText('2 rows with problems were left out.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Undo this import' }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Undo this import' });
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText('Why are you undoing it?'), 'Wrong year');
    await user.click(confirm);
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ expectedVersion: 6, reason: 'Wrong year' }));
  });

  it('offers no undo without the permission', async () => {
    serve({ [`GET ${ONE}`]: done, [`GET ${ONE}/rows`]: page([]) });
    open(`/import-books/${TEST_IMPORT_ID}`, ['imports.view']);
    expect(await screen.findByText('Your old books are in')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo this import' })).not.toBeInTheDocument();
  });
});

describe('taking books out', () => {
  it('asks for the chosen software, dates and lists, and saves the file', async () => {
    const user = userEvent.setup();
    const createObjectURL = vi.fn(() => 'blob:books');
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    serve({ 'GET /exports/books': () => new Response('PK', { status: 200, headers: { 'Content-Disposition': 'attachment; filename="books.xlsx"' } }) });
    open('/export-books?dateFrom=2025-04-01&dateTo=2026-03-31');
    await user.click(await screen.findByRole('radio', { name: /BUSY, Miracle or Excel/ }));
    await user.click(screen.getByRole('checkbox', { name: /Include accounts/ }));
    await user.click(screen.getByRole('button', { name: 'Download' }));
    await waitFor(() => expect(createObjectURL).toHaveBeenCalled());
    const asked = new URLSearchParams(calls.find((c) => c.path.startsWith('/exports/books'))!.path.split('?')[1]);
    expect(Object.fromEntries(asked)).toEqual({ format: 'excel', from: '2025-04-01', to: '2026-03-31', masters: 'false' });
  });
});
