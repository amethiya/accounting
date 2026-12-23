import type { InvoiceShareView } from '@books/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ShareSalesDocument } from './ShareSalesDocument.js';
import { createInvoiceShare, emailInvoiceShare, fetchInvoiceShare, revokeInvoiceShares } from '../../../shared/api/salesShare.js';
import { i18n } from '../../../shared/i18n/instance.js';
import { SALES_NAMESPACES } from '../../../shared/i18n/useAppTranslation.js';
import { useSessionStore } from '../../../shared/model/session.store.js';
import { initTestI18n } from '../../../shared/testing/i18nTestUtils.js';
import { resetSessionForTest, TEST_USER } from '../../../shared/testing/sessionTestUtils.js';

vi.mock('../../../shared/api/salesShare.js', () => ({
  salesShareKeys: { view: (companyKey: string, invoiceId: string) => ['sales-share', companyKey, invoiceId] },
  fetchInvoiceShare: vi.fn(),
  createInvoiceShare: vi.fn(),
  emailInvoiceShare: vi.fn(),
  revokeInvoiceShares: vi.fn(),
}));

const VIEW: InvoiceShareView = {
  activeLinks: 2,
  lastViewedAt: null,
  whatsappNumber: '919876543210',
  email: 'buyer@example.test',
  suggested: { locale: 'en', subject: 'Invoice INV/1 from Demo', message: 'Please find invoice INV/1.' },
};
const LINK = { id: '7f3f3a53-8f0f-4a63-9d6a-1f2d3c4b5a69', url: 'https://app.example.test/shared/invoice#token=abc', expiresAt: '2027-03-23T00:00:00.000Z' };
const POSTED = { id: 'inv-1', number: 'INV/1', status: 'posted' };

function renderShare(doc: { id: string; number: string | null; status: string } = POSTED) {
  render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={new QueryClient()}>
        <ShareSalesDocument doc={doc} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
}

async function openDialog() {
  const user = userEvent.setup();
  renderShare();
  await user.click(screen.getByRole('button', { name: 'Share' }));
  await screen.findByLabelText(/^Message/);
  return user;
}

beforeAll(async () => {
  await initTestI18n(SALES_NAMESPACES);
});

beforeEach(() => {
  resetSessionForTest();
  useSessionStore.setState({ status: 'authenticated', user: TEST_USER, permissions: ['sales.view', 'sales.share'], activeCompanyId: 'company-1' });
  vi.mocked(fetchInvoiceShare).mockResolvedValue(VIEW);
  vi.mocked(createInvoiceShare).mockResolvedValue(LINK);
  vi.mocked(emailInvoiceShare).mockResolvedValue({ id: LINK.id, expiresAt: LINK.expiresAt });
  vi.mocked(revokeInvoiceShares).mockResolvedValue({ revoked: 2 });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('when Share is offered', () => {
  it('is hidden without sales.share', () => {
    useSessionStore.setState({ permissions: ['sales.view'] });
    renderShare();
    expect(screen.queryByRole('button', { name: 'Share' })).not.toBeInTheDocument();
  });

  it.each([
    { id: 'a', number: null, status: 'draft' },
    { id: 'b', number: 'INV/2', status: 'voided' },
    { id: 'c', number: 'INV/3', status: 'discarded' },
  ])('is hidden on an unnumbered or cancelled invoice ($status, $number)', (doc) => {
    renderShare(doc);
    expect(screen.queryByRole('button', { name: 'Share' })).not.toBeInTheDocument();
  });
});

describe('WhatsApp', () => {
  it('opens the customer chat with the message and a new link', async () => {
    const tab = { opener: {}, location: { href: '' }, close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    const user = await openDialog();
    await user.click(screen.getByRole('button', { name: 'Open WhatsApp' }));
    await waitFor(() => expect(tab.location.href).toBe(`https://wa.me/919876543210?text=${encodeURIComponent(`Please find invoice INV/1.\n\n${LINK.url}`)}`));
    expect(createInvoiceShare).toHaveBeenCalledWith('inv-1', 'whatsapp');
    expect(tab.opener).toBeNull();
  });

  it('makes no link when the pop-up is blocked or the number is wrong', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    const user = await openDialog();
    await user.click(screen.getByRole('button', { name: 'Open WhatsApp' }));
    expect(await screen.findByText(/blocked the WhatsApp tab/)).toBeInTheDocument();
    await user.clear(screen.getByLabelText(/^WhatsApp number/));
    await user.type(screen.getByLabelText(/^WhatsApp number/), '12345');
    expect(screen.getByRole('button', { name: 'Open WhatsApp' })).toBeDisabled();
    expect(createInvoiceShare).not.toHaveBeenCalled();
  });

  it('closes the empty tab and says why when the link cannot be made', async () => {
    const tab = { opener: {}, location: { href: '' }, close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    vi.mocked(createInvoiceShare).mockRejectedValue(new Error('down'));
    const user = await openDialog();
    await user.click(screen.getByRole('button', { name: 'Open WhatsApp' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(tab.close).toHaveBeenCalled();
  });
});

it('shows the link and copies the same one again instead of making another', async () => {
  const user = await openDialog();
  const copy = screen.getByRole('button', { name: 'Copy link' });
  await user.click(copy);
  expect(await screen.findByDisplayValue(LINK.url)).toBeInTheDocument();
  await waitFor(() => expect(copy).toBeEnabled());
  await user.click(copy);
  expect(createInvoiceShare).toHaveBeenCalledTimes(1);
});

it('sends an email only to valid addresses', async () => {
  const user = await openDialog();
  await user.click(screen.getByRole('button', { name: 'Send by email' }));
  const to = screen.getByLabelText(/^To/);
  await user.clear(to);
  await user.type(to, 'not-an-address');
  await user.click(screen.getByRole('button', { name: 'Send email' }));
  expect(await screen.findByText(/valid email addresses/)).toBeInTheDocument();
  expect(emailInvoiceShare).not.toHaveBeenCalled();

  await user.clear(to);
  await user.type(to, 'one@example.test, Two@example.test');
  await user.click(screen.getByRole('button', { name: 'Send email' }));
  await waitFor(() =>
    expect(emailInvoiceShare).toHaveBeenCalledWith('inv-1', { to: ['one@example.test', 'two@example.test'], subject: VIEW.suggested.subject, message: VIEW.suggested.message }),
  );
});

it('turns links off only after a second click', async () => {
  const user = await openDialog();
  await user.click(screen.getByRole('button', { name: 'Turn off links' }));
  expect(revokeInvoiceShares).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Turn off' }));
  await waitFor(() => expect(revokeInvoiceShares).toHaveBeenCalledWith('inv-1'));
});
