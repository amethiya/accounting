import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FundFlowPage } from './FundFlowPage.js';
import { GstPaymentRegisterPage, ItcRegisterPage, RcmRegisterPage } from './GstRegisterPages.js';
import { LateInterestPage } from './LateInterestPage.js';
import { renderModulePage } from '../../shared/testing/moduleTestUtils.js';
import { StockSpeedPage } from '../inventory/index.js';

const id = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`;
const meta = (key: string) => ({ key, generatedAt: '2026-12-23T10:00:00.000Z', range: { from: '2026-04-01', to: '2026-12-31' }, currency: 'INR', warnings: [] });
const KEYS = ['fund_flow', 'late_payment_interest', 'rcm_register', 'itc_register', 'gst_payment_register', 'stock_speed'];
const base = {
  'GET /reports/catalog': { groups: [{ group: 'registers', items: KEYS.map((key) => ({ key, group: 'registers', canExport: true, canPrint: true, favourite: false })) }], favourites: [] },
  'GET /accounting/settings': { booksStartDate: '2025-04-01', lockedThrough: null, financialYearStartMonth: 4, hasPostedVouchers: true, currentFinancialYear: { label: '2026-27', startDate: '2026-04-01', endDate: '2027-03-31' } },
};
const ALL = ['reports.view', 'reports.export', 'accounting.view', 'accounting.edit', 'sales.view', 'purchase.view', 'inventory.view'];
const open = (element: React.ReactElement, path: string, api: object, permissions = ALL) => renderModulePage(element, { permissions, api: { ...base, ...api }, path });
afterEach(() => vi.unstubAllGlobals());

describe('fund flow', () => {
  const flow = {
    meta: meta('fund_flow'),
    range: { dateFrom: '2026-04-01', dateTo: '2026-12-31', fyLabel: '2026-27' },
    operations: { rows: [{ id: 'profit', name: '', labelKey: 'profit', amount: '1000.00' }], total: '1000.00' },
    sources: { rows: [{ id: 'funds', name: '', labelKey: 'funds', amount: '1000.00' }, { id: 'l1', name: 'Bank loan', ledgerId: id(1), amount: '5000.00' }], total: '6000.00' },
    applications: { rows: [], total: '0.00' },
    net: '6000.00',
    workingCapital: { rows: [{ id: 'c', name: 'Cash', ledgerId: id(2), side: 'asset', opening: '0.00', closing: '6000.00', change: '6000.00' }], opening: '0.00', closing: '6000.00', change: '6000.00' },
    difference: '0.00',
    balanced: true,
  };
  it('names its own lines, links ledgers and says nothing when it balances', async () => {
    await open(<FundFlowPage />, '/reports/fund-flow', { 'GET /reports/fund-flow': flow });
    expect(await screen.findByRole('link', { name: 'Bank loan' })).toHaveAttribute('href', expect.stringContaining(`/accounting/ledgers/${id(1)}`));
    expect(screen.getAllByText('Working capital').length).toBeGreaterThan(0);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
  it('shows a difference instead of hiding it', async () => {
    await open(<FundFlowPage />, '/reports/fund-flow', { 'GET /reports/fund-flow': { ...flow, difference: '10.00', balanced: false } });
    expect(await screen.findByRole('alert')).toHaveTextContent(/10\.00/);
  });
});

describe('interest on late payments', () => {
  const empty = { meta: meta('late_payment_interest'), side: 'receivable', dateFrom: '2026-04-01', dateTo: '2026-12-31', ratesSet: false, rows: [], parties: [], totals: { bills: 0, interest: '0.00' } };
  const row = {
    targetType: 'sales_invoice', targetId: id(3), number: 'INV/7', date: '2026-10-01', dueDate: '2026-11-01', partyId: id(4), partyName: 'Asha Traders', billAmount: '36500.00', unpaid: '18250.00',
    annualRate: '10.0000', freeDays: 0, days: 40, interest: '300.00',
    periods: [{ from: '2026-11-02', to: '2026-11-21', days: 20, balance: '36500.00', interest: '200.00' }, { from: '2026-11-22', to: '2026-12-11', days: 20, balance: '18250.00', interest: '100.00' }],
  };
  it('asks for a rate first, and saves one for all customers', async () => {
    const page = await open(<LateInterestPage />, '/reports/late-payment-interest', {
      'GET /reports/late-payment-interest': empty,
      'GET /late-interest/terms': { items: [] },
      'PUT /late-interest/terms': { items: [] },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /everyone|all customers/i }));
    const form = await screen.findByRole('dialog');
    await user.type(within(form).getByLabelText(/Interest a year/), '18');
    await user.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(page.sent().at(-1)?.body).toEqual({ side: 'receivable', partyId: null, annualRate: '18', freeDays: 0, version: 0 }));
  });
  it('shows each stretch of days when part was paid', async () => {
    await open(<LateInterestPage />, '/reports/late-payment-interest', {
      'GET /reports/late-payment-interest': { ...empty, ratesSet: true, rows: [row], parties: [{ partyId: id(4), partyName: 'Asha Traders', bills: 1, interest: '300.00' }], totals: { bills: 1, interest: '300.00' } },
      'GET /late-interest/terms': { items: [] },
    });
    expect(await screen.findByRole('link', { name: 'INV/7' })).toHaveAttribute('href', `/sales/invoices/${id(3)}`);
    expect(screen.getByText(/02-11-2026.*21-11-2026/)).toBeInTheDocument();
  });
  it('gives a reader no buttons', async () => {
    await open(<LateInterestPage />, '/reports/late-payment-interest', { 'GET /reports/late-payment-interest': empty, 'GET /late-interest/terms': { items: [] } }, ['reports.view', 'sales.view']);
    await screen.findByText('Interest rates');
    expect(screen.queryByRole('button', { name: /everyone|all customers/i })).not.toBeInTheDocument();
  });
});

describe('GST registers', () => {
  const heads = { taxable: '1000.00', igst: '0.00', cgst: '90.00', sgst: '90.00', cess: '0.00', tax: '180.00' };
  const bill = { documentType: 'purchase_bill', documentId: id(5), number: 'PB/1', date: '2026-12-01', supplierName: 'Transporter', supplierGstin: null, supplierBillNumber: 'T1', ...heads };
  it('links a reverse charge bill', async () => {
    await open(<RcmRegisterPage />, '/reports/rcm-register', { 'GET /reports/rcm-register': { meta: meta('rcm_register'), rows: [{ ...bill, credit: '180.00' }], totals: { ...heads, credit: '180.00' } } });
    expect(await screen.findByRole('link', { name: 'PB/1' })).toHaveAttribute('href', `/purchase/bills/${id(5)}`);
  });
  it('filters credit on the server', async () => {
    const more = { taken: '180.00', blocked: '0.00', reversed: '0.00' };
    const page = await open(<ItcRegisterPage />, '/reports/itc-register', { 'GET /reports/itc-register': { meta: meta('itc_register'), rows: [{ ...bill, ...more, reverseCharge: false }], totals: { ...heads, ...more } } });
    await screen.findByRole('link', { name: 'PB/1' });
    const user = userEvent.setup();
    await user.click(screen.getByRole('combobox', { name: 'Credit' }));
    await user.click((await screen.findAllByRole('option'))[1]!);
    await waitFor(() => expect(page.requests.filter((r) => r.path === '/reports/itc-register').at(-1)?.query.get('credit')).toBe('taken'));
  });
  it('opens the entry behind a payment', async () => {
    const paid = { voucherId: id(6), date: '2026-12-20', number: 'PV/1', kind: 'paid', reference: 'CH-1', narration: null, creditUsed: '0.00', due: '0.00', paid: '180.00', balance: '0.00' };
    await open(<GstPaymentRegisterPage />, '/reports/gst-payment-register', {
      'GET /reports/gst-payment-register': { meta: meta('gst_payment_register'), opening: '180.00', rows: [paid], totals: { creditUsed: '0.00', due: '0.00', paid: '180.00' }, closing: '0.00' },
    });
    expect(await screen.findByRole('link', { name: 'PV/1' })).toHaveAttribute('href', expect.stringContaining(id(6)));
    expect(screen.getByText('CH-1')).toBeInTheDocument();
  });
});

describe('fast and slow stock', () => {
  it('shows days left, and asks the server for one kind', async () => {
    const row = { itemId: id(7), itemName: 'Bulb', unit: 'NOS', opening: '0.0000', inward: '100.0000', outward: '90.0000', closing: '10.0000', perDay: '1.5000', daysLeft: 6, lastOutOn: '2026-12-16', speed: 'fast' };
    const page = await open(<StockSpeedPage />, '/inventory/reports/speed', {
      'GET /inventory/reports/speed': { meta: meta('stock_speed'), dateFrom: '2026-04-01', dateTo: '2026-12-31', days: 60, fastDays: 30, slowDays: 90, rows: [row], counts: { fast: 1, normal: 0, slow: 0, not_moving: 2 }, total: 1 },
    });
    expect(await screen.findByRole('link', { name: 'Bulb' })).toHaveAttribute('href', `/inventory/stock/${id(7)}`);
    const user = userEvent.setup();
    await user.click(screen.getByRole('combobox', { name: 'Speed' }));
    await user.click(await screen.findByRole('option', { name: /\(2\)/ }));
    await waitFor(() => expect(page.requests.filter((r) => r.path === '/inventory/reports/speed').at(-1)?.query.get('speed')).toBe('not_moving'));
  });
});
