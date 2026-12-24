import type { BackupOverview } from '@books/shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { BackupsPage } from './BackupsPage.js';
import { i18n, initI18n } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { TestProviders } from '../../shared/testing/renderTestUtils.js';
import { jsonResponse, resetSessionForTest } from '../../shared/testing/sessionTestUtils.js';
import { TEST_BRAND } from '../../shared/testing/testBrand.js';

const NAME = 'books-20261224-013000.bkp';
const recent = new Date(Date.now() - 3600_000).toISOString();
const GOOD: BackupOverview = {
  on: true,
  keep: 14,
  nextRunAt: new Date(Date.now() + 3600_000).toISOString(),
  running: false,
  lastRun: { startedAt: recent, finishedAt: recent, startedBy: 'schedule', problem: null },
  folderProblem: false,
  backups: [{ name: NAME, madeAt: recent, bytes: 2048, checking: false, lastCheck: null }],
};

function show(overview: BackupOverview, permissions = ['settings.view', 'settings.edit']) {
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${new URL(input, 'http://localhost').pathname}`);
      return Promise.resolve(jsonResponse(200, overview));
    }),
  );
  useSessionStore.setState({ status: 'authenticated', accessToken: 'token', permissions });
  render(
    <TestProviders>
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <BackupsPage />
        </MemoryRouter>
      </I18nextProvider>
    </TestProviders>,
  );
  return calls;
}

describe('backups page', () => {
  beforeAll(async () => {
    await initI18n({ brand: TEST_BRAND });
    await i18n.loadNamespaces(['backups', 'common', 'errors']);
  });
  beforeEach(() => resetSessionForTest());
  afterEach(() => vi.unstubAllGlobals());

  it('says how to turn backups on when the server has none', async () => {
    show({ ...GOOD, on: false, nextRunAt: null, lastRun: null, backups: [] });
    expect(await screen.findByText('Backups are off')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Back up now' })).toBeNull();
  });

  it('starts a backup after asking, and checks one file', async () => {
    const user = userEvent.setup();
    const calls = show(GOOD);
    await user.click(await screen.findByRole('button', { name: 'Back up now' }));
    expect(calls.some((c) => c.startsWith('POST'))).toBe(false);
    await user.click(screen.getAllByRole('button', { name: 'Back up now' }).at(-1)!);
    await vi.waitFor(() => expect(calls).toContain('POST /api/v1/platform/backups'));
    await user.click((await screen.findAllByRole('button', { name: 'Check' }))[0]!);
    await vi.waitFor(() => expect(calls).toContain(`POST /api/v1/platform/backups/${NAME}/check`));
  });

  it('warns when the newest backup is more than two days old, and hides the buttons from people who cannot change settings', async () => {
    const old = new Date(Date.now() - 3 * 86_400_000).toISOString();
    show({ ...GOOD, backups: [{ ...GOOD.backups[0]!, madeAt: old }] }, ['settings.view']);
    expect(await screen.findByText('No good backup in the last two days')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Back up now' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Check' })).toBeNull();
  });
});
