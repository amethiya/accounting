import type { SharedInvoice } from '@books/shared';
import { render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { SharedInvoicePage } from './SharedInvoicePage.js';
import { ApiError } from '../../shared/api/client.js';
import { lookupSharedInvoice } from '../../shared/api/salesShare.js';
import { i18n } from '../../shared/i18n/instance.js';
import { SALES_NAMESPACES } from '../../shared/i18n/useAppTranslation.js';
import { initTestI18n } from '../../shared/testing/i18nTestUtils.js';

vi.mock('../../shared/api/salesShare.js', () => ({ lookupSharedInvoice: vi.fn(), fetchSharedInvoicePdf: vi.fn() }));
// The sign-in layout needs the resolved brand; it is not what this page is about.
vi.mock('../../widgets/auth-layout/index.js', () => ({ AuthLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));

const INVOICE: SharedInvoice = {
  companyName: 'Demo Company',
  customerName: 'Sharma Traders',
  number: 'INV/26-27/00002',
  date: '2026-12-23',
  dueDate: '2027-01-07',
  grandTotal: '1680.00',
  amountDue: '1344.00',
  status: 'due',
  upi: { upiId: 'demo.shop@okbank', uri: 'upi://pay?pa=demo.shop@okbank&am=1344.00&cu=INR', qr: 'data:image/svg+xml;base64,PHN2Zy8+' },
  expiresAt: '2027-03-23T00:00:00.000Z',
};

function renderPage(hash = '#token=abc') {
  window.history.replaceState(null, '', `/shared/invoice${hash}`);
  render(
    <I18nextProvider i18n={i18n}>
      <SharedInvoicePage />
    </I18nextProvider>,
  );
}

beforeAll(async () => {
  await initTestI18n(SALES_NAMESPACES);
});
beforeEach(() => {
  vi.mocked(lookupSharedInvoice).mockResolvedValue(INVOICE);
});
afterEach(() => {
  vi.clearAllMocks();
});

it('shows what is due with a code and a payment link', async () => {
  renderPage();
  expect(await screen.findByText('Invoice INV/26-27/00002')).toBeInTheDocument();
  expect(lookupSharedInvoice).toHaveBeenCalledWith('abc');
  expect(screen.getByText('₹1,344.00')).toBeInTheDocument();
  expect(screen.getByRole('img')).toHaveAttribute('src', INVOICE.upi!.qr);
  expect(screen.getByRole('link', { name: 'Pay with a UPI app' })).toHaveAttribute('href', INVOICE.upi!.uri);
});

it('asks for no money on a cancelled invoice', async () => {
  vi.mocked(lookupSharedInvoice).mockResolvedValue({ ...INVOICE, status: 'cancelled', amountDue: '0.00', upi: null });
  renderPage();
  expect(await screen.findByText(/nothing to pay/)).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Pay with a UPI app' })).not.toBeInTheDocument();
});

it('says a link does not work when it is refused or incomplete', async () => {
  vi.mocked(lookupSharedInvoice).mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'x', undefined, { reason: 'SALES_SHARE_INVALID' }));
  renderPage();
  expect(await screen.findByText('This link does not work any more')).toBeInTheDocument();
});

it('makes no call without a token', () => {
  renderPage('');
  expect(screen.getByText('This link does not work any more')).toBeInTheDocument();
  expect(lookupSharedInvoice).not.toHaveBeenCalled();
});
