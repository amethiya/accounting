import type { PracticeNoticeResponse } from '@books/shared';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PracticeNoticesPage } from './PracticeNoticesPage.js';
import * as noticesApi from '../../shared/api/notices.js';
import { renderModulePage } from '../../shared/testing/moduleTestUtils.js';

const FIRM = '11111111-1111-4111-8111-111111111111';
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const switchToCompany = vi.fn().mockResolvedValue(undefined);
const firm = vi.hoisted(() => ({ id: null as string | null }));
vi.mock('../../entities/review-queue/index.js', () => ({ useFirmId: () => firm.id }));
vi.mock('../../shared/hooks/useActingContext.js', () => ({ useActingContext: () => ({ switchToCompany }) }));

const answer: PracticeNoticeResponse = {
  data: [
    {
      id: id(1),
      code: 'NT-00001',
      tax: 'gst',
      subject: 'Return not filed',
      reference: null,
      receivedOn: '2026-12-01',
      replyBy: '2026-12-20',
      daysLeft: -3,
      demand: null,
      handler: null,
      status: 'open',
      fileCount: 0,
      version: 1,
      company: { id: id(7), name: 'Bela Stores' },
    },
  ],
  page: 1,
  pageSize: 25,
  total: 1,
  totalPages: 1,
  summary: { open: 1, late: 1, soon: 0, demand: '0.00' },
};
afterEach(() => vi.unstubAllGlobals());

describe('notices of all clients', () => {
  it("opens a notice in its client's books", async () => {
    firm.id = FIRM;
    const read = vi.spyOn(noticesApi, 'listPracticeNotices').mockResolvedValue(answer);
    await renderModulePage(<PracticeNoticesPage />, { permissions: ['gst.view'], api: {} });
    await userEvent.setup().click(await screen.findByText('Bela Stores'));
    expect(read.mock.calls[0]![0]).toBe(FIRM);
    expect(screen.getByText('3 days late')).toBeInTheDocument();
    expect(switchToCompany).toHaveBeenCalledWith(id(7), `/notices/${id(1)}`);
  });

  it('says what to do when no firm is open', async () => {
    firm.id = null;
    await renderModulePage(<PracticeNoticesPage />, { permissions: ['gst.view'], api: {} });
    expect(await screen.findByText(/Open your firm/)).toBeInTheDocument();
  });
});
