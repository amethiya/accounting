import type { TdsHeldEntry, TdsHeldResponse } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

import { TdsHeldBackPage } from './TdsHeldBackPage.js';
import { todayIso } from '../../shared/lib/dates.js';
import { onePage, refusal, renderModulePage, testParty } from '../../shared/testing/moduleTestUtils.js';
import { ToastProvider } from '../../shared/ui/index.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const entry = (over: Partial<TdsHeldEntry> = {}): TdsHeldEntry => ({
  id: id(1), partyId: id(2), partyName: 'Asha Traders', invoiceId: id(3), invoiceNumber: 'INV-7', heldOn: '2026-05-10', tax: '1000.00', note: null, state: 'recorded', proof: 'waiting', customerTan: null,
  certificateNumber: null, certificateDate: null, inTaxStatement: false, voucherId: id(4), voucherNumber: 'JV-9', unmatched: false, ...over,
});
const year = (over: Partial<TdsHeldResponse> = {}): TdsHeldResponse => ({
  taxYear: 2026, total: '1000.00', confirmed: '0.00', certificate: '0.00', waiting: '1000.00', draftCount: 0, entries: [entry()], canPost: true,
  suggestions: [{ invoiceId: id(5), invoiceNumber: 'INV-8', invoiceDate: '2026-04-20', partyId: id(6), partyName: 'Bharat Foods', unpaid: '2000.00', rate: '2.0000' }], ...over,
});
const all = ['tds.view', 'tds.create', 'tds.edit', 'tds.export', 'accounting.create', 'banking.view', 'banking.edit', 'masters.view'];
const LIST = 'GET /tds/held-back';
const screenUnderTest = (
  <ToastProvider>
    <TdsHeldBackPage />
  </ToastProvider>
);
afterEach(() => vi.unstubAllGlobals());

it('records a short-paid invoice in two clicks', async () => {
  const page = await renderModulePage(screenUnderTest, { permissions: all, api: { [LIST]: year(), 'POST /tds/held-back': { entry: entry({ tax: '2000.00' }) } } });
  const user = userEvent.setup();
  expect(await screen.findByText('Tax at 2%')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Record' }));
  const form = within(await screen.findByRole('dialog'));
  expect(form.getByText('Bharat Foods, INV-8, 20-04-2026')).toBeInTheDocument();
  await user.click(form.getByRole('button', { name: 'Record tax' }));
  await waitFor(() => expect(page.sent()).toHaveLength(1));
  expect(page.sent()[0]!.body).toMatchObject({ partyId: id(6), invoiceId: id(5), tax: '2000.00', heldOn: todayIso(), post: true });
  expect(await screen.findByText(/2,000\.00 tax recorded/)).toBeInTheDocument();
});

it('refuses more than the invoice has unpaid, and keeps its reference on a retry', async () => {
  const page = await renderModulePage(screenUnderTest, { permissions: all, api: { [LIST]: year(), 'POST /tds/held-back': () => refusal(422, 'VALIDATION_FAILED', 'TDS_HELD_EXCEEDS_INVOICE', { params: { unpaid: '1500.00' } }) } });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Record' }));
  const form = within(await screen.findByRole('dialog'));
  const tax = form.getByLabelText(/^Tax held back/);
  await user.clear(tax);
  await user.type(tax, '2500');
  await user.click(form.getByRole('button', { name: 'Record tax' }));
  expect(await form.findByText(/Only ₹2,000\.00 is unpaid/)).toBeInTheDocument();
  expect(page.sent()).toHaveLength(0);
  await user.clear(tax);
  await user.type(tax, '2000');
  await user.click(form.getByRole('button', { name: 'Record tax' }));
  expect(await form.findByText(/is unpaid on this invoice/)).toBeInTheDocument();
  await user.click(form.getByRole('button', { name: 'Record tax' }));
  await waitFor(() => expect(page.sent()).toHaveLength(2));
  const refs = page.sent().map((r) => (r.body as { clientRef: string }).clientRef);
  expect(refs[0]).toBe(refs[1]);
});

it('records tax with no invoice, and says when it is only a draft', async () => {
  const page = await renderModulePage(screenUnderTest, {
    permissions: all,
    api: {
      [LIST]: year({ suggestions: [] }),
      'GET /masters/parties': onePage([testParty(id(2), 'Asha Traders')]),
      'GET /tds/held-back/invoices': { items: [{ id: id(3), number: 'INV-7', date: '2026-05-01', unpaid: '1000.00' }] },
      'POST /tds/held-back': { entry: entry({ state: 'draft', invoiceId: null, invoiceNumber: null, tax: '500.00' }) },
    },
  });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Record tax held back' }));
  const form = within(await screen.findByRole('dialog', { name: 'Record tax a customer held back' }));
  await user.click(form.getByRole('button', { name: 'Record tax' }));
  expect(await form.findByText('Choose a customer')).toBeInTheDocument();
  await user.type(form.getByLabelText(/^Customer/), 'Asha');
  await user.click(await screen.findByRole('option', { name: /Asha Traders/ }));
  await waitFor(() => expect(form.getByLabelText(/^Invoice/)).toBeEnabled());
  await user.click(form.getByLabelText(/^Invoice/));
  await user.click(await screen.findByRole('option', { name: 'No invoice here, such as an advance' }));
  await user.type(form.getByLabelText(/^Tax held back/), '500');
  await user.click(form.getByRole('button', { name: 'Record tax' }));
  await waitFor(() => expect(page.sent()).toHaveLength(1));
  expect(page.sent()[0]!.body).not.toHaveProperty('invoiceId');
  // The server kept it as a draft (an amount limit), so the message must not say it is in the books.
  expect(await screen.findByText(/Draft saved for ₹500\.00 tax/)).toBeInTheDocument();
});

it('saves the proof, and checks the TAN first', async () => {
  const page = await renderModulePage(screenUnderTest, { permissions: all, api: { [LIST]: year(), [`PUT /tds/held-back/${id(1)}/proof`]: { entry: entry({ proof: 'confirmed' }) } } });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Add proof' }));
  const form = within(await screen.findByRole('dialog'));
  await user.type(form.getByLabelText(/^Customer's TAN/), 'mum1');
  await user.click(form.getByRole('button', { name: 'Save proof' }));
  expect(await form.findByText('A TAN has 4 letters, 5 digits and 1 letter')).toBeInTheDocument();
  await user.clear(form.getByLabelText(/^Customer's TAN/));
  await user.type(form.getByLabelText(/^Customer's TAN/), 'muma12345b');
  await user.type(form.getByLabelText(/^Certificate number/), 'ABC123');
  await user.click(form.getByLabelText(/Form 168/));
  await user.click(form.getByRole('button', { name: 'Save proof' }));
  await waitFor(() => expect(page.sent()).toHaveLength(1));
  expect(page.sent()[0]!.body).toEqual({ customerTan: 'MUMA12345B', certificateNumber: 'ABC123', certificateDate: null, inTaxStatement: true });
});

it('downloads only after asking, and cancels only with a reason', async () => {
  const page = await renderModulePage(screenUnderTest, { permissions: all, api: { [LIST]: year(), [`POST /tds/held-back/${id(1)}/cancel`]: { entry: entry({ state: 'cancelled' }) } } });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Download list' }));
  await screen.findByRole('alertdialog');
  expect(page.requests.some((r) => r.path === '/tds/held-back/export')).toBe(false);
  await user.click(screen.getByRole('button', { name: 'Download' }));
  await waitFor(() => expect(page.requests.find((r) => r.path === '/tds/held-back/export')?.query.get('confirmed')).toBe('true'));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  await user.click(screen.getByRole('button', { name: 'Cancel entry' }));
  const ask = within(await screen.findByRole('dialog'));
  await user.type(ask.getByLabelText(/^Reason/), 'Wrong customer');
  await user.click(ask.getByRole('button', { name: 'Cancel it' }));
  await waitFor(() => expect(page.sent()[0]?.body).toEqual({ reason: 'Wrong customer' }));
});

it('gives a viewer the figures and no way to change them', async () => {
  await renderModulePage(screenUnderTest, { permissions: ['tds.view'], api: { [LIST]: year() } });
  await screen.findByText('Asha Traders');
  for (const name of ['Record', 'Record tax held back', 'Add proof', 'Cancel entry', 'Download list']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
});
