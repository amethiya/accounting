import type { ItcMatchRow } from '@books/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { MakeDraftBills } from './index.js';
import { i18n, initI18n } from '../../shared/i18n/index.js';
import { GST_NAMESPACES } from '../../shared/i18n/useAppTranslation.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { TestProviders } from '../../shared/testing/renderTestUtils.js';
import { TEST_USER, jsonResponse, resetSessionForTest } from '../../shared/testing/sessionTestUtils.js';
import { TEST_BRAND } from '../../shared/testing/testBrand.js';
import { ItcRowActions } from '../decide-itc-match/index.js';

/** T-5703: bills only the supplier reported become drafts, one or all at once. */
const BILL = '6b7c0a52-6d0c-4a83-9f0e-1f2f3a4b5c6d';
const KEY = '27AAACR5055K1ZO|invoice|MM9|2026';
const made = (over = {}) => ({ created: [{ rowKey: KEY, billId: BILL, number: 'MM/9', supplierName: 'Metal Mart', checkRate: false }], skipped: [], newSuppliers: 1, left: 0, ...over });
let sent: unknown[];

function show(node: ReactNode, answer: unknown = made(), permissions = ['gst.view', 'gst.edit', 'purchase.create', 'purchase.view']) {
  useSessionStore.setState({ status: 'authenticated', accessToken: 'token', user: TEST_USER, permissions, activeCompanyId: 'company-1' });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      sent.push(JSON.parse(String(init?.body)));
      return jsonResponse(200, answer);
    }),
  );
  return render(
    <I18nextProvider i18n={i18n}>
      <TestProviders>
        <MemoryRouter>{node}</MemoryRouter>
      </TestProviders>
    </I18nextProvider>,
  );
}
const itcRow = (over: Partial<ItcMatchRow> = {}): ItcMatchRow =>
  ({ key: KEY, status: 'portal_only', portal: { docType: 'invoice', docNumber: 'MM/9' }, books: null, differences: null, flags: [], decision: null, draftBillId: null, ...over }) as unknown as ItcMatchRow;

beforeAll(async () => {
  await initI18n({ brand: TEST_BRAND });
  await i18n.loadNamespaces([...GST_NAMESPACES]);
});
beforeEach(() => {
  sent = [];
  resetSessionForTest();
});
afterEach(() => vi.unstubAllGlobals());

describe('making draft bills from the GST file', () => {
  it('makes all of the month after a yes, and says what to check and what was left out', async () => {
    const user = userEvent.setup();
    show(
      <MakeDraftBills period="2026-06" periodLabel="June 2026" waiting={3} />,
      made({
        created: [...made().created, { rowKey: 'x', billId: '7b7c0a52-6d0c-4a83-9f0e-1f2f3a4b5c6d', number: 'MIX-1', supplierName: 'Metal Mart', checkRate: true }],
        skipped: [{ rowKey: 'y', number: 'CN-1', supplierName: 'Metal Mart', reason: 'not_an_invoice' }],
      }),
    );
    expect(screen.getByText('3 entries are in GSTR-2B but not in your books')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Make draft bills' }));
    expect(sent).toEqual([]);
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Make the drafts' }));
    expect(await within(dialog).findByText('2 draft bills made')).toBeInTheDocument();
    expect(sent).toEqual([{ period: '2026-06' }]);
    expect(within(dialog).getByText(/1 new supplier was added/)).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'MIX-1' })).toHaveAttribute('href', '/purchase/bills/7b7c0a52-6d0c-4a83-9f0e-1f2f3a4b5c6d');
    expect(within(dialog).getByText(/It is a credit or debit note, not a bill/)).toBeInTheDocument();
  });

  it('is not offered with nothing waiting, or without the permission to make bills', () => {
    const { unmount } = show(<MakeDraftBills period="2026-06" periodLabel="June 2026" waiting={0} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    unmount();
    show(<MakeDraftBills period="2026-06" periodLabel="June 2026" waiting={2} />, made(), ['gst.view', 'gst.edit']);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('makes one from its row, opens a draft already made, and offers none for a credit note', async () => {
    const user = userEvent.setup();
    const { unmount } = show(<ItcRowActions row={itcRow()} period="2026-06" />);
    await user.click(screen.getByRole('button', { name: 'Make draft bill' }));
    await waitFor(() => expect(sent).toEqual([{ period: '2026-06', rowKeys: [KEY] }]));
    unmount();
    const second = show(<ItcRowActions row={itcRow({ draftBillId: BILL })} period="2026-06" />);
    expect(screen.getByRole('link', { name: 'Open the draft' })).toHaveAttribute('href', `/purchase/bills/${BILL}`);
    expect(screen.queryByRole('button', { name: 'Make draft bill' })).not.toBeInTheDocument();
    second.unmount();
    show(<ItcRowActions row={itcRow({ portal: { docType: 'credit_note', docNumber: 'CN-1' } as never })} period="2026-06" />);
    expect(screen.queryByRole('button', { name: 'Make draft bill' })).not.toBeInTheDocument();
  });
});
