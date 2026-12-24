import type { FileFoldersView, FileView } from '@books/shared';
import { TooltipProvider } from '@books/ui';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Suspense } from 'react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { FilesPage } from './FilesPage.js';
import * as api from '../../shared/api/files.js';
import { i18n, initI18n } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { TestProviders } from '../../shared/testing/renderTestUtils.js';
import { TEST_BRAND } from '../../shared/testing/testBrand.js';

vi.mock('../../shared/api/files.js', async (original) => ({
  ...(await original<typeof api>()),
  listFiles: vi.fn(),
  getFileFolders: vi.fn(),
  uploadFiles: vi.fn(),
  updateFile: vi.fn(),
  removeFile: vi.fn(),
  fetchFileContent: vi.fn(),
}));

const ID = '00000000-0000-4000-8000-00000000000';
const file = (n: number, over: Partial<FileView>): FileView => ({
  source: 'store',
  id: `${ID}${n}`,
  folder: 'agreements',
  fileName: `paper-${n}.pdf`,
  contentType: 'application/pdf',
  sizeBytes: 2048,
  note: null,
  uploadedBy: { kind: 'person', id: `${ID}9`, name: 'Asha' },
  createdAt: '2026-12-20T10:00:00.000Z',
  parent: null,
  internal: false,
  canOpen: true,
  canEdit: true,
  canRemove: true,
  ...over,
});
const ROWS = [
  file(1, { note: 'Shop lease' }),
  file(2, { source: 'purchase', folder: 'purchase_papers', canEdit: false, canRemove: false, parent: { type: 'purchase_bill', id: `${ID}5`, label: 'Acme · B-17' } }),
  file(3, { source: 'statement', folder: 'bank_statements', canOpen: false, canEdit: false, canRemove: false }),
];
const folders = (canAdd: boolean): FileFoldersView => ({
  folders: [
    { folder: 'agreements', count: 1, canAdd },
    { folder: 'purchase_papers', count: 1, canAdd: false },
  ],
  total: 2,
});

function renderPage(url = '/files') {
  render(
    <TestProviders>
      <I18nextProvider i18n={i18n}>
        <TooltipProvider>
          <MemoryRouter initialEntries={[url]}>
            <Suspense fallback="loading">
              <FilesPage />
            </Suspense>
          </MemoryRouter>
        </TooltipProvider>
      </I18nextProvider>
    </TestProviders>,
  );
}

describe('FilesPage', () => {
  beforeAll(async () => {
    await initI18n({ brand: TEST_BRAND });
    await i18n.loadNamespaces(['files']);
  });
  beforeEach(() => {
    vi.clearAllMocks();
    useSessionStore.setState({ status: 'authenticated', activeCompanyId: `${ID}7` });
    vi.mocked(api.getFileFolders).mockResolvedValue(folders(true));
    vi.mocked(api.listFiles).mockResolvedValue({ data: ROWS, page: 1, pageSize: 50, total: 3, totalPages: 1 });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('lists files with their folder and a link to what they belong to', async () => {
    renderPage();
    expect((await screen.findAllByText('paper-1.pdf')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Shop lease').length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'Acme · B-17' })[0]).toHaveAttribute('href', `/purchase/bills/${ID}5`);
  });

  it('asks the server for one folder when its tile is pressed', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: /^Purchase bills/ }));
    await waitFor(() => expect(vi.mocked(api.listFiles).mock.lastCall?.[0]).toMatchObject({ folder: 'purchase_papers' }));
  });

  it.each([
    ['desktop', true],
    ['phone', false],
  ])('offers only the actions the server allows (%s)', async (_name, desktop) => {
    vi.stubGlobal('matchMedia', () => ({ matches: desktop, addEventListener: () => undefined, removeEventListener: () => undefined }));
    renderPage();
    await screen.findAllByText('paper-2.pdf');
    // A desktop row without actions has no menu; the phone card always has one.
    const menus = screen.getAllByRole('button', { name: desktop ? /^Actions for/ : /moreActions/ });
    expect(menus).toHaveLength(desktop ? 2 : 3);
    await userEvent.click(menus[1]!);
    const menu = await screen.findByRole('menu');
    expect(within(menu).getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['View', 'Download']);
  });

  it('hides Add files from someone who may not add', async () => {
    vi.mocked(api.getFileFolders).mockResolvedValue(folders(false));
    renderPage();
    await screen.findByRole('button', { name: /^Agreements/ });
    expect(screen.queryByRole('button', { name: 'Add files' })).toBeNull();
  });

  it('refuses a wrong file type, then uploads to the open folder', async () => {
    vi.mocked(api.uploadFiles).mockResolvedValue({ files: [] });
    renderPage('/files?folder=agreements');
    await userEvent.click(await screen.findByRole('button', { name: 'Add files' }));
    const input = await screen.findByTestId('add-files-input');
    fireEvent.change(input, { target: { files: [new File(['x'], 'run.exe')] } });
    expect(await screen.findByText(/run\.exe cannot be added/)).toBeInTheDocument();
    const lease = new File(['%PDF-1.4'], 'lease.pdf', { type: 'application/pdf' });
    fireEvent.change(input, { target: { files: [lease] } });
    await userEvent.click(await screen.findByRole('button', { name: 'Save 1 file' }));
    await waitFor(() => expect(vi.mocked(api.uploadFiles).mock.lastCall?.[0]).toEqual({ folder: 'agreements', note: '', files: [lease] }));
  });

  it('keeps the dialog open and says why when the server refuses the upload', async () => {
    vi.mocked(api.uploadFiles).mockRejectedValue(new Error('offline'));
    renderPage('/files?folder=agreements');
    await userEvent.click(await screen.findByRole('button', { name: 'Add files' }));
    fireEvent.change(await screen.findByTestId('add-files-input'), { target: { files: [new File(['%PDF-1.4'], 'lease.pdf', { type: 'application/pdf' })] } });
    await userEvent.click(await screen.findByRole('button', { name: 'Save 1 file' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
    expect(within(dialog).getByText('lease.pdf')).toBeInTheDocument();
  });

  it('asks for a folder before uploading, and refuses empty and oversized files', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Add files' }));
    const input = await screen.findByTestId('add-files-input');
    fireEvent.change(input, { target: { files: [new File([], 'blank.pdf')] } });
    expect(await screen.findByText('blank.pdf is empty.')).toBeInTheDocument();
    const big = new File(['x'], 'big.pdf');
    Object.defineProperty(big, 'size', { value: 10 * 1024 * 1024 + 1 });
    fireEvent.change(input, { target: { files: [big] } });
    expect(await screen.findByText('big.pdf is larger than 10 MB.')).toBeInTheDocument();
    fireEvent.change(input, { target: { files: [new File(['x'], 'ok.pdf')] } });
    await userEvent.click(await screen.findByRole('button', { name: 'Save 1 file' }));
    expect(await screen.findByText('Choose a folder.')).toBeInTheDocument();
    expect(api.uploadFiles).not.toHaveBeenCalled();
  });

  async function openRowAction(name: string) {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }));
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for paper-1.pdf' }));
    await userEvent.click(await screen.findByRole('menuitem', { name }));
  }

  it('sends only what changed when a file is renamed', async () => {
    vi.mocked(api.updateFile).mockResolvedValue(ROWS[0]!);
    await openRowAction('Edit details');
    const name = await screen.findByDisplayValue('paper-1.pdf');
    await userEvent.clear(name);
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(api.updateFile).not.toHaveBeenCalled();
    await userEvent.type(name, 'Shop lease.pdf');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(api.updateFile).toHaveBeenCalledWith(`${ID}1`, { fileName: 'Shop lease.pdf' }));
  });

  it('removes a file only after the person confirms', async () => {
    vi.mocked(api.removeFile).mockResolvedValue(undefined);
    await openRowAction('Remove');
    const confirm = await screen.findByRole('button', { name: 'Remove file' });
    expect(api.removeFile).not.toHaveBeenCalled();
    await userEvent.click(confirm);
    await waitFor(() => expect(api.removeFile).toHaveBeenCalledWith(`${ID}1`));
  });

  it('explains an empty store', async () => {
    vi.mocked(api.listFiles).mockResolvedValue({ data: [], page: 1, pageSize: 50, total: 0, totalPages: 1 });
    renderPage();
    expect((await screen.findAllByText('No files yet.')).length).toBeGreaterThan(0);
  });
});
