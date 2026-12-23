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

/** T-5701 and T-5702: the screens that turn a sheet into invoices and bills, and shop files into GST figures. */
const ALL = ['imports.view', 'imports.create', 'imports.edit', 'accounting.view', 'accounting.approve', 'accounting.delete', 'sales.view', 'sales.edit', 'masters.view'];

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
            <Route path="/import-documents" element={<BookImportsPage purpose="documents" />} />
            <Route path="/import-documents/:id" element={<BookImportPage purpose="documents" />} />
            <Route path="/online-sales" element={<BookImportsPage purpose="shops" />} />
            <Route path="/online-sales/:id" element={<BookImportPage purpose="shops" />} />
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

const none = { total: 0, create: 0, match: 0, errors: 0, warnings: 0 };
const documents = testAnalysis({
  companyName: null,
  counts: { group: none, account: { ...none, total: 2, create: 2 }, item: none, entry: none, invoice: { ...none, total: 3, create: 3 }, bill: { ...none, total: 1, create: 1 } },
  entriesByType: [],
  openingDate: null,
  documents: { sales: { count: 3, taxable: '10000.00', tax: '1800.00', total: '11800.00' }, purchases: { count: 1, taxable: '500.00', tax: '25.00', total: '525.00' } },
});
const sheetImport = (over = {}) => testImport({ purpose: 'documents', source: 'spreadsheet', files: [{ name: 'june.xlsx', sizeBytes: 10 }], analysis: documents, ...over });
const row = (over: Record<string, unknown>) => ({ id: '2b7c0a52-6d0c-4a83-9f0e-1f2f3a4b5c6d', kind: 'invoice', title: 'SI/1', detail: 'Meena Stores', date: '2026-06-02', amount: '1180.00', side: null, action: 'create', issues: [], targetId: null, lines: [], items: [], ...over });

const heads = (taxable: string, igst: string) => ({ taxable, igst, cgst: '0.00', sgst: '0.00', cess: '0.00' });
const GSTIN = '29AABCA1234F1C5';
const shopAnalysis = (over = {}) =>
  testAnalysis({
    companyName: null,
    counts: { group: none, account: none, item: none, entry: none, shop: { ...none, total: 5, create: 5 } },
    entriesByType: [],
    openingDate: null,
    lastDate: '2026-06-28',
    shop: {
      recognised: 'amazon',
      shop: { platform: 'amazon', name: 'Amazon', gstin: null },
      gstinFound: null,
      months: [{ month: '2026-06', invoices: 4, returns: 1, cancelled: 0, sales: heads('4000.00', '720.00'), returned: heads('1000.00', '180.00'), net: '3540.00' }],
      tcs: '15.00',
    },
    ...over,
  });
const shopImport = (over = {}) => testImport({ purpose: 'shops', source: 'spreadsheet', files: [{ name: 'mtr_b2c.csv', sizeBytes: 10 }], analysis: shopAnalysis(), ...over });
const shop = { id: '3b7c0a52-6d0c-4a83-9f0e-1f2f3a4b5c6d', version: 2, platform: 'amazon', name: 'Amazon', gstin: null, partyId: '4b7c0a52-6d0c-4a83-9f0e-1f2f3a4b5c6d', documents: 5, lastDate: '2026-06-28', months: [{ month: '2026-06', sales: '4000.00', returned: '1000.00', tax: '540.00' }] };

describe('sales and purchases from a sheet', () => {
  it('sends the sheet as invoices and bills, and offers samples', async () => {
    const user = userEvent.setup();
    const createObjectURL = vi.fn(() => 'blob:sample');
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    serve({ 'GET /imports/books': page([]), 'POST /imports/books': jsonResponse(202, sheetImport({ status: 'queued', analysis: null })), [`GET ${ONE}`]: sheetImport({ status: 'importing', analysis: null }) });
    open('/import-documents');
    expect(await screen.findByText('No sheets brought in yet')).toBeInTheDocument();
    expect(calls[0]!.path).toContain('purpose=documents');
    await user.click(screen.getByRole('button', { name: 'Download a sales sample' }));
    expect(createObjectURL).toHaveBeenCalled();

    await user.upload(screen.getByLabelText('Choose files to bring in'), new File(['a'], 'june.csv'));
    expect(await screen.findByText('Making your invoices and bills')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')!.path).toBe('/imports/books?purpose=documents');
  });

  it('asks for a sheet when another kind of file is dropped', async () => {
    const user = userEvent.setup({ applyAccept: false });
    serve({ 'GET /imports/books': page([]) });
    open('/import-documents');
    await user.upload(await screen.findByLabelText('Choose files to bring in'), new File(['a'], 'Master.xml'));
    expect(await screen.findByRole('alert')).toHaveTextContent('If you have a zip file, open it');
  });

  it('shows the totals, the lines and the problems in words, and keeps drafts when asked', async () => {
    const user = userEvent.setup();
    const analysis = { ...documents, counts: { ...documents.counts, invoice: { ...none, total: 3, create: 3, errors: 1 } } };
    serve({
      [`GET ${ONE}`]: sheetImport({ analysis }),
      [`GET ${ONE}/rows`]: page([
        row({ issues: [{ code: 'TAX_KIND_DIFFERS', severity: 'error', params: { charged: 'igst', state: 'Maharashtra' } }, { code: 'DOCUMENT_ROWS_DIFFER', severity: 'error', params: { field: 'party' } }], items: [{ item: 'Bottle', hsn: '7323', quantity: '4.0000', gstRate: '18', taxable: '1000.00', tax: '180.00' }] }),
      ]),
      [`POST ${ONE}/confirm`]: jsonResponse(202, sheetImport({ status: 'import_queued', version: 4 })),
    });
    open(`/import-documents/${TEST_IMPORT_ID}`);
    const sales = (await screen.findByRole('rowheader', { name: 'Sales' })).closest('tr')!;
    expect(within(sales).getByText(/11,800\.00/)).toBeInTheDocument();
    expect(await screen.findByText(/sale or purchase within Maharashtra has CGST and SGST/)).toBeInTheDocument();
    expect(screen.getByText('Lines with this number do not agree on: Customer or supplier')).toBeInTheDocument();
    expect(screen.getByText('Bottle')).toBeInTheDocument();
    expect(calls.some((c) => c.path.includes('kind=invoice&show=errors'))).toBe(true);
    // Nothing about old books here.
    expect(screen.queryByText('Opening balances')).not.toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: /Keep them as drafts/ }));
    await user.click(screen.getByRole('checkbox', { name: /Leave out 1 row/ }));
    await user.click(screen.getByRole('button', { name: 'Make the drafts' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ expectedVersion: 3, leaveOutProblems: true, asDrafts: true }));
  });

  it('offers only sales and purchases for a sheet it cannot read', async () => {
    const user = userEvent.setup();
    const sheet = testSheet({ kind: 'sales', headers: ['Day', 'Whom'], columns: { date: 0 }, missing: ['party'] });
    serve({ [`GET ${ONE}`]: sheetImport({ analysis: { ...documents, blockers: ['SHEETS_NEED_MATCHING'], sheets: [sheet] } }) });
    open(`/import-documents/${TEST_IMPORT_ID}`);
    const region = await screen.findByRole('region', { name: 'accounts.xlsx: Sheet1' });
    expect(within(region).getByText('Still needed: Customer or supplier')).toBeInTheDocument();
    await user.click(within(region).getByRole('combobox', { name: 'This sheet holds' }));
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual(['Sales', 'Purchases', 'Nothing, skip it']);
  });

  it('leads to the invoices and bills that were made', async () => {
    serve({
      [`GET ${ONE}`]: sheetImport({ status: 'completed', result: { groups: 0, accounts: 2, items: 0, entries: 0, leftOut: 0, invoices: 3, bills: 1, drafts: 0 } }),
      [`GET ${ONE}/rows`]: page([row({ targetId: '5b7c0a52-6d0c-4a83-9f0e-1f2f3a4b5c6d' })]),
    });
    open(`/import-documents/${TEST_IMPORT_ID}`);
    expect(await screen.findByText('Your invoices and bills are in')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See the invoices' })).toHaveAttribute('href', '/sales/invoices');
    expect(screen.getByRole('link', { name: 'See the bills' })).toHaveAttribute('href', '/purchase/bills');
    expect(await screen.findByRole('link', { name: 'SI/1' })).toHaveAttribute('href', '/sales/invoices/5b7c0a52-6d0c-4a83-9f0e-1f2f3a4b5c6d');
  });
});

describe('online shop sales', () => {
  it('says how to get each shop’s files and lists the shops', async () => {
    const user = userEvent.setup();
    serve({ 'GET /imports/books': page([]), 'GET /online-sales/shops': { items: [shop] } });
    open('/online-sales');
    expect(await screen.findByText(/Tax Document Library/)).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Meesho' }));
    expect(screen.getByText(/it holds a sales file and a returns file/)).toBeInTheDocument();
    expect(await screen.findByText('GSTIN not added yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open its account' })).toHaveAttribute('href', `/masters/customers/${shop.partyId}`);
  });

  it('adds the GSTIN GSTR-1 names the shop by, and refuses one of another kind', async () => {
    const user = userEvent.setup();
    serve({ 'GET /imports/books': page([]), 'GET /online-sales/shops': { items: [shop] }, [`PATCH /online-sales/shops/${shop.id}`]: { ...shop, version: 3, gstin: GSTIN } });
    open('/online-sales');
    await user.click(await screen.findByRole('button', { name: 'Add GSTIN' }));
    const dialog = await screen.findByRole('dialog');
    const input = within(dialog).getByRole('textbox');
    await user.type(input, '27AAPFU0939F1ZV');
    expect(within(dialog).getByText(/This is not a GSTIN of that kind/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.clear(input);
    await user.type(input, GSTIN.toLowerCase());
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ expectedVersion: 2, gstin: GSTIN }));
  });

  it('shows the month as it will reach GST, and saves the shop without asking about columns', async () => {
    const user = userEvent.setup();
    serve({
      [`GET ${ONE}`]: shopImport({ analysis: shopAnalysis({ sheets: [testSheet({ kind: 'shop_sales' })], notices: [{ code: 'SHOP_GSTIN_MISSING', params: { shop: 'Amazon' } }] }) }),
      [`GET ${ONE}/rows`]: page([row({ kind: 'shop', title: 'BOM7-3', detail: 'credit_note' })]),
      [`PUT ${ONE}/mapping`]: jsonResponse(202, shopImport({ status: 'queued', version: 4, analysis: null })),
    });
    open(`/online-sales/${TEST_IMPORT_ID}`);
    const month = (await screen.findByRole('rowheader', { name: 'June 2026' })).closest('tr')!;
    expect(within(month).getByText('4 sales')).toBeInTheDocument();
    expect(within(month).getByText('1 return')).toBeInTheDocument();
    expect(within(month).getByText(/3,540\.00/)).toBeInTheDocument();
    expect(screen.getByText(/The GSTIN of Amazon is not known yet/)).toBeInTheDocument();
    expect(await screen.findByText(/Return$/)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Sheet1/ })).not.toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: /GSTIN for tax collected/ }), GSTIN);
    await user.click(screen.getByRole('button', { name: 'Save the shop and check again' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body).toMatchObject({ mapping: { shop: { platform: 'amazon', name: 'Amazon', gstin: GSTIN } } }));
  });

  it('asks which shop and which columns when it does not know the file', async () => {
    const user = userEvent.setup();
    const analysis = shopAnalysis({ blockers: ['SHOP_NOT_CHOSEN'], sheets: [testSheet({ kind: 'shop_sales', columns: { date: 0, state: 1, taxable: 2 } })], shop: { recognised: null, shop: null, gstinFound: null, months: [], tcs: '0.00' } });
    serve({ [`GET ${ONE}`]: shopImport({ analysis }), [`PUT ${ONE}/mapping`]: jsonResponse(202, shopImport({ status: 'queued', version: 4, analysis: null })) });
    open(`/online-sales/${TEST_IMPORT_ID}`);
    expect(await screen.findByText('Which shop is this?')).toBeInTheDocument();
    expect(screen.getByText('1 answer left')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /Sheet1/ })).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: /Name in your books/ }), 'Myntra');
    await user.click(screen.getByRole('button', { name: 'Save answers and check again' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body).toMatchObject({ mapping: { shop: { platform: 'other', name: 'Myntra', gstin: null } } }));
  });

  it('says who can bring shop sales in when the company checks papers first', async () => {
    const user = userEvent.setup();
    serve({
      [`GET ${ONE}`]: shopImport({ analysis: shopAnalysis({ sheets: [testSheet({ kind: 'shop_sales' })] }) }),
      [`GET ${ONE}/rows`]: page([]),
      [`POST ${ONE}/confirm`]: jsonResponse(409, { error: { code: 'REVIEW_SUBMISSION_REQUIRED', message: 'x', details: { policy: 'internal' } } }),
    });
    open(`/online-sales/${TEST_IMPORT_ID}`);
    await user.click(await screen.findByRole('button', { name: 'Add these sales' }));
    expect(await screen.findByText(/shop sales have no draft to check/)).toBeInTheDocument();
  });

  it('keeps the import on screen when one of its repeated reads fails', async () => {
    serve({
      [`GET ${ONE}`]: (n: number) => (n === 1 ? shopImport({ status: 'importing' }) : n === 2 ? jsonResponse(429, { error: { code: 'RATE_LIMITED', message: 'x' } }) : shopImport({ status: 'importing' })),
    });
    open(`/online-sales/${TEST_IMPORT_ID}`);
    await screen.findByRole('heading', { name: 'Online shop sales' });
    await waitFor(() => expect(calls.filter((c) => c.path === ONE).length).toBeGreaterThan(1), { timeout: 5000 });
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  }, 10_000);
});
