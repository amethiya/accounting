import type { CreateTdsEntryBody, TdsPendingRow, TdsSection } from '@books/shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { RecordTdsDialog } from './RecordTdsDialog.js';
import { useSessionStore } from '../../../shared/model/session.store.js';
import { loadTestStrings } from '../../../shared/testing/loadTestStrings.js';
import { errorResponse, jsonResponse, resetSessionForTest } from '../../../shared/testing/sessionTestUtils.js';
import { TranslatedTestProviders } from '../../../shared/testing/TranslatedTestProviders.js';

const legal: TdsSection = {
  code: '1027', kind: 'tds', name: 'Legal and professional fees', statuteRef: '', oldSection: '194J', rate: '10.0000', noPanFloor: '20.0000',
  thresholdMode: 'aggregate', thresholdSingle: null, thresholdAggregate: '50000.00', payeeClass: 'any', effectiveFrom: '2026-04-01',
};
const row: TdsPendingRow = {
  sourceType: 'expense', sourceId: '11111111-1111-4111-8111-111111111111', sourceNumber: 'EXP-1', documentDate: '2026-04-10',
  partyId: '22222222-2222-4222-8222-222222222222', partyName: 'Test Legal', pan: 'AAAFA1234A', sectionCode: '1027', documentAmount: '30000.00',
  recordedBase: '0.00', base: '30000.00', rate: '10.0000', rateReason: 'standard', tax: '3000.00', liableOn: '2026-04-10',
};

const posted: CreateTdsEntryBody[] = [];
const onClose = vi.fn();

beforeAll(() => loadTestStrings('tds'));

beforeEach(() => {
  resetSessionForTest();
  useSessionStore.setState({ status: 'authenticated', accessToken: 'test-token', permissions: ['tds.view'], activeCompanyId: '33333333-3333-4333-8333-333333333333' });
  posted.length = 0;
  onClose.mockClear();
  vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      posted.push(JSON.parse(String(init.body)) as CreateTdsEntryBody);
      return Promise.resolve(errorResponse(422, 'VALIDATION_FAILED', 'refused'));
    }
    return Promise.resolve(jsonResponse(200, { items: String(url).includes('/tds/sections') ? [legal] : [] }));
  }));
});
afterEach(() => vi.unstubAllGlobals());

async function open(canPost: boolean) {
  render(
    <TranslatedTestProviders>
      <MemoryRouter>
        <RecordTdsDialog kind="tds" row={row} canPost={canPost} onClose={onClose} />
      </MemoryRouter>
    </TranslatedTestProviders>,
  );
  await screen.findByText('Tax at 10%');
  return userEvent.setup();
}

it('works out the tax as the amount changes and sends what was typed', async () => {
  const user = await open(true);
  expect(screen.getByText(/3,000\.00/)).toBeInTheDocument();
  const amount = screen.getByLabelText(/Amount before GST/);
  await user.clear(amount);
  await user.type(amount, '20000');
  await user.tab();
  expect(screen.getByText(/2,000\.00/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Record tax' }));
  await waitFor(() => expect(posted).toHaveLength(1));
  expect(posted[0]).toMatchObject({ kind: 'tds', sourceId: row.sourceId, sectionCode: '1027', deductionDate: '2026-04-10', post: true });
  expect(Number(posted[0]!.base)).toBe(20000);
});

it('keeps the form and its reference after a failure, so a retry cannot record the tax twice', async () => {
  const user = await open(true);
  await user.click(screen.getByRole('button', { name: 'Record tax' }));
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Record tax' }));
  await waitFor(() => expect(posted).toHaveLength(2));
  expect(posted[1]!.clientRef).toBe(posted[0]!.clientRef);
  expect(onClose).not.toHaveBeenCalled();
});

it('saves a draft for someone who cannot post', async () => {
  const user = await open(false);
  await user.click(screen.getByRole('button', { name: 'Save as draft' }));
  await waitFor(() => expect(posted).toHaveLength(1));
  expect(posted[0]!.post).toBe(false);
});

it('asks for the certificate details before sending', async () => {
  const user = await open(true);
  await user.click(screen.getByLabelText('The party gave a lower-rate certificate'));
  await user.click(screen.getByRole('button', { name: 'Record tax' }));
  expect(await screen.findByText('Enter the certificate number')).toBeInTheDocument();
  expect(posted).toHaveLength(0);
});
