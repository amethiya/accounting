import type { LoanDetail } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LoanPage } from './LoanPage.js';
import { LoansPage } from './LoansPage.js';
import { yearOptions } from '../../shared/lib/financial-years.js';
import { renderModulePage } from '../../shared/testing/moduleTestUtils.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const loan: LoanDetail = {
  id: id(1), code: 'LN-00001', name: 'SBI term loan', kind: 'personal', status: 'active', lender: null, principal: '500000.00', annualRate: '10', emi: '10624.00', outstanding: '493542.67', paidCount: 1,
  nextDueDate: '2025-06-01', version: 4, accountNumber: null, months: 60, startDate: '2025-04-01', firstDueDate: '2025-05-01', ledger: null, receiptVoucherId: null, notes: null, rateChanges: [],
  repayments: [{ id: id(2), kind: 'emi', number: 1, date: '2025-05-01', principal: '6457.33', interest: '4166.67', charges: '0.00', total: '10624.00', outstandingAfter: '493542.67', voucherId: null, canUndo: true }],
  upcoming: [{ number: 2, dueDate: '2025-06-01', opening: '493542.67', interest: '4112.86', principal: '6511.14', amount: '10624.00', closing: '487031.53' }],
  interestPaid: '4166.67', interestToCome: '4112.86',
};
const at = { path: `/loans/list/${id(1)}`, route: '/loans/list/:id' };
const all = ['loans.view', 'loans.create', 'loans.edit', 'loans.approve', 'loans.delete'];
afterEach(() => vi.unstubAllGlobals());

describe('yearOptions', () => {
  it('counts back from the running year', () => {
    expect(yearOptions('2026-04-01', 2)).toEqual([{ value: '2026-04-01', label: '2026-27' }, { value: '2025-04-01', label: '2025-26' }]);
    expect(yearOptions('1999-04-01', 1)[0]!.label).toBe('1999-00');
    expect(yearOptions(undefined)).toEqual([]);
  });
});

describe('one loan', () => {
  it('starts an instalment from the next due split and sends it', async () => {
    const page = await renderModulePage(<LoanPage />, { ...at, permissions: all, api: { [`GET /loans/${id(1)}`]: loan, [`POST /loans/${id(1)}/repayments`]: loan } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Pay instalment' }));
    const form = within(await screen.findByRole('dialog'));
    expect(form.getByLabelText(/^Principal part/)).toHaveValue('6511.14');
    await user.click(form.getByRole('button', { name: 'Pay instalment' }));
    await waitFor(() => expect(page.sent()).toHaveLength(1));
    expect(page.sent()[0]!.body).toMatchObject({ kind: 'emi', principal: '6511.14', interest: '4112.86', paidFromLedgerId: null, version: 4 });
  });

  it('asks for a reason before undoing a payment', async () => {
    const page = await renderModulePage(<LoanPage />, { ...at, permissions: all, api: { [`GET /loans/${id(1)}`]: loan, [`POST /loans/${id(1)}/repayments/${id(2)}/undo`]: loan } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.type(dialog.getByLabelText(/^Reason/), 'Paid twice');
    await user.click(dialog.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(page.sent()[0]?.body).toEqual({ reason: 'Paid twice', version: 4 }));
  });

  it('shows a viewer no way to change anything', async () => {
    await renderModulePage(<LoanPage />, { ...at, permissions: ['loans.view'], api: { [`GET /loans/${id(1)}`]: loan } });
    await screen.findByText('SBI term loan');
    for (const name of ['Pay instalment', 'Pay early', 'Edit', 'Change rate', 'Undo']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
  });
});

describe('adding a loan', () => {
  it('drops the bank accounts when the loan is personal', async () => {
    const page = await renderModulePage(<LoansPage />, {
      permissions: all,
      api: {
        'GET /loans/summary': { activeCount: 0, outstanding: '0.00', dueIn30Days: '0.00', overdueCount: 0, upcoming: [] },
        'GET /loans': { data: [], page: 1, pageSize: 25, total: 0, totalPages: 1 },
        'POST /loans': loan,
      },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Add loan' }));
    const form = within(await screen.findByRole('dialog'));
    await user.type(form.getByLabelText(/^Loan name/), 'Home loan');
    await user.type(form.getByLabelText(/^Amount borrowed/), '500000');
    await user.type(form.getByLabelText(/^Interest per year/), '10');
    await user.type(form.getByLabelText(/^Number of monthly/), '60');
    await user.type(form.getByLabelText(/^First instalment/), '2099-05-01');
    expect(form.getByLabelText(/^Money received in/)).toBeInTheDocument();
    await user.click(form.getByRole('combobox', { name: /^Type/ }));
    await user.click(await screen.findByRole('option', { name: /Personal/ }));
    expect(form.queryByLabelText(/^Money received in/)).not.toBeInTheDocument();
    await user.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(page.sent()).toHaveLength(1));
    expect(page.sent()[0]!.body).toMatchObject({ name: 'Home loan', kind: 'personal', months: 60, emi: null, ledgerId: null, receivedInLedgerId: null });
  });
});
