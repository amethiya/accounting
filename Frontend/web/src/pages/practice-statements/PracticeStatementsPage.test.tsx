import { STATEMENT_FAILURE_CODES } from '@books/shared';
import type { PracticeStatementUploadRow } from '@books/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PracticeStatementsPage } from './PracticeStatementsPage.js';
import { ApiError } from '../../shared/api/client.js';
import * as statementApi from '../../shared/api/statement.js';
import { FIRM_CONTEXT, ID, asDesktop, clients, stubRequests, uploads } from '../../shared/testing/practiceClientFixtures.js';
import { renderPage } from '../../shared/testing/renderPage.js';
import { signIn } from '../../shared/testing/yearEndFixtures.js';

const PERMISSIONS = ['company.view', 'statement.view', 'statement.create'];
const open = () => renderPage(<PracticeStatementsPage />, '/practice/statements', '/practice/statements');
const pdf = (name: string) => new File(['%PDF'], name, { type: 'application/pdf' });
const pick = async (...files: File[]) => fireEvent.change(await screen.findByLabelText('Choose statement files'), { target: { files } });
const rowOf = (name: string) => within(screen.getByTitle(name).closest('li') as HTMLElement);

const upload = (patch: Partial<PracticeStatementUploadRow>): PracticeStatementUploadRow => ({
  id: ID(81),
  company: { id: ID(1), name: 'Alpha Traders' },
  bankAccountName: 'HDFC current',
  filename: 'nov.pdf',
  status: 'parsed',
  failureCode: null,
  accountMismatch: false,
  periodFrom: '2026-11-01',
  periodTo: '2026-11-30',
  rowCount: 42,
  uploadedByName: 'Meera Shah',
  createdAt: '2026-12-01T06:00:00.000Z',
  ...patch,
});

const routes = (rows: PracticeStatementUploadRow[] = []) => ({
  'GET /practice/clients/bank-accounts': () => ({ clients }),
  'GET /practice/clients/statement-uploads': () => uploads(rows),
});

describe('PracticeStatementsPage', () => {
  beforeEach(() => {
    asDesktop();
    signIn(PERMISSIONS, FIRM_CONTEXT);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("sends each file into its own client's books, with the guess shown first", async () => {
    stubRequests(routes());
    const send = vi.spyOn(statementApi, 'uploadStatement').mockResolvedValue({} as never);
    const user = userEvent.setup();
    await open();
    await pick(pdf('Alpha Traders 4321.pdf'), pdf('Beta Stores.pdf'));

    expect(rowOf('Alpha Traders 4321.pdf').getByText('Guessed from the file name, please check')).toBeInTheDocument();
    await user.type(rowOf('Beta Stores.pdf').getByLabelText('PDF password for Beta Stores.pdf'), 'secret');
    await user.click(screen.getByRole('button', { name: 'Upload 2 files' }));

    expect(await screen.findByText(/2 uploaded\./)).toBeInTheDocument();
    expect(send.mock.calls.map(([input]) => [input.companyId, input.bankAccountId, input.file.name, input.password])).toEqual([
      [ID(1), ID(11), 'Alpha Traders 4321.pdf', undefined],
      [ID(2), ID(21), 'Beta Stores.pdf', 'secret'],
    ]);
    expect(rowOf('Beta Stores.pdf').getByLabelText('PDF password for Beta Stores.pdf')).toHaveValue('');
  });

  it('carries the client in the header, never the firm', async () => {
    const sent = stubRequests({ ...routes(), 'POST /statement/uploads': () => new Response('{}', { status: 500 }) });
    const user = userEvent.setup();
    await open();
    await pick(pdf('Beta Stores.pdf'));
    await user.click(screen.getByRole('button', { name: 'Upload 1 file' }));
    await waitFor(() => expect(sent.some((r) => r.method === 'POST')).toBe(true));
    const request = sent.find((r) => r.method === 'POST');
    expect(request?.headers['X-Company-Id']).toBe(ID(2));
    expect(request?.headers).not.toHaveProperty('X-Scope');
    expect(request?.form?.get('bankAccountId')).toBe(ID(21));
  });

  it('holds back a file without a client, and sends it once one is chosen', async () => {
    stubRequests(routes());
    const send = vi.spyOn(statementApi, 'uploadStatement').mockResolvedValue({} as never);
    const user = userEvent.setup();
    await open();
    await pick(pdf('scan001.pdf'));
    expect(rowOf('scan001.pdf').getByText('Choose client and account')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Upload' })).toBeDisabled();

    await user.click(rowOf('scan001.pdf').getByLabelText('Client for scan001.pdf'));
    await user.click(await screen.findByRole('option', { name: /Beta Stores/ }));
    // Its only account is filled in.
    await user.click(await screen.findByRole('button', { name: 'Upload 1 file' }));
    await waitFor(() => expect(send).toHaveBeenCalledWith(expect.objectContaining({ companyId: ID(2), bankAccountId: ID(21) })));
  });

  it('goes on after a file that fails, and can send that file again', async () => {
    stubRequests(routes());
    const send = vi
      .spyOn(statementApi, 'uploadStatement')
      .mockRejectedValueOnce(new ApiError(403, 'FORBIDDEN', 'no'))
      .mockResolvedValue({} as never);
    const user = userEvent.setup();
    await open();
    await pick(pdf('Alpha Traders 4321.pdf'), pdf('Beta Stores.pdf'));
    await user.click(screen.getByRole('button', { name: 'Upload 2 files' }));
    expect(await rowOf('Beta Stores.pdf').findByText('Uploaded')).toBeInTheDocument();
    expect(rowOf('Alpha Traders 4321.pdf').getByText('Not uploaded')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Upload 1 file' }));
    expect(await rowOf('Alpha Traders 4321.pdf').findByText('Uploaded')).toBeInTheDocument();
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('waits and tries the same file again when the server says there were too many requests', async () => {
    stubRequests(routes());
    const send = vi
      .spyOn(statementApi, 'uploadStatement')
      .mockRejectedValueOnce(new ApiError(429, 'RATE_LIMITED', 'slow down', undefined, { retryAfterMs: 20 }))
      .mockResolvedValue({} as never);
    const user = userEvent.setup();
    await open();
    await pick(pdf('Beta Stores.pdf'));
    await user.click(screen.getByRole('button', { name: 'Upload 1 file' }));
    expect(await rowOf('Beta Stores.pdf').findByText('Uploaded')).toBeInTheDocument();
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('refuses a file it cannot read, skips a file picked twice, and stops at 50', async () => {
    stubRequests(routes());
    await open();
    const same = pdf('Beta Stores.pdf');
    await pick(new File(['x'], 'photo.jpg'), same, same);
    expect(rowOf('photo.jpg').getByText('Only PDF, Excel and CSV files can be read.')).toBeInTheDocument();
    expect(screen.getAllByTitle('Beta Stores.pdf')).toHaveLength(1);
    await pick(...Array.from({ length: 50 }, (_, i) => new File(['x'], `f${i}.csv`)));
    expect(within(screen.getByRole('list', { name: 'Files to upload' })).getAllByRole('listitem')).toHaveLength(50);
    expect(screen.getByText('2 files were left out. You can upload 50 at a time.')).toBeInTheDocument();
  }, 20_000);

  it('lists what became of the files, with a warning when the account number is different', async () => {
    const [code] = STATEMENT_FAILURE_CODES;
    stubRequests(routes([upload({ accountMismatch: true }), upload({ id: ID(82), filename: 'bad.pdf', status: 'failed', failureCode: code ?? null, rowCount: 0 })]));
    await open();
    const good = within((await screen.findByTitle('nov.pdf')).closest('tr') as HTMLElement);
    expect(good.getByText('01-11-2026 to 30-11-2026')).toBeInTheDocument();
    expect(good.getByText('42 entries')).toBeInTheDocument();
    expect(good.getByText('The account number in the file is different. Check the client and account.')).toBeInTheDocument();
    expect(within(screen.getByTitle('bad.pdf').closest('tr') as HTMLElement).getByText('Failed')).toBeInTheDocument();
  });

  it('says what to do when no client has a bank account', async () => {
    stubRequests({ ...routes(), 'GET /practice/clients/bank-accounts': () => ({ clients: [clients[2]] }) });
    await open();
    expect(await screen.findByText('No client has a bank account yet')).toBeInTheDocument();
    expect(screen.queryByLabelText('Choose statement files')).not.toBeInTheDocument();
  });
});
