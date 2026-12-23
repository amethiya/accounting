import type { EmployeeDetail, PayrollRunDetail, PayslipView } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { EmployeePage } from './EmployeePage.js';
import { PayRunPage } from './PayRunPage.js';
import { PayslipPage } from './PayslipPage.js';
import { refusal, renderModulePage } from '../../shared/testing/moduleTestUtils.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const slip: PayslipView = {
  id: id(2), employee: { id: id(3), name: 'Asha', code: 'EMP-00001' }, employedDays: '30', unpaidDays: '3', basic: '18000.00', hra: '7200.00', conveyance: '0.00', special: '0.00', extraPay: '0.00', extraNote: null,
  gross: '25200.00', pfWages: '15000.00', pfEmployee: '1800.00', pension: '1250.00', pfEmployer: '550.00', pfInsurance: '75.00', esiWages: '0.00', esiEmployee: '0.00', esiEmployer: '0.00',
  professionalTax: '200.00', incomeTax: '0.00', otherDeduction: '0.00', deductionNote: null, deductions: '2000.00', net: '23200.00', version: 4,
};
const run: PayrollRunDetail = {
  id: id(1), month: '2026-06', status: 'draft', people: 1, gross: '25200.00', net: '23200.00', cost: '27575.00', unpaid: '0.00', version: 7, pfAdmin: '500.00', voucherId: null, slips: [slip],
  dues: [{ what: 'salary', amount: '23200.00', payment: null }],
};
const at = { path: `/payroll/runs/${id(1)}`, route: '/payroll/runs/:id' };
const all = ['payroll.view', 'payroll.create', 'payroll.edit', 'payroll.approve'];
afterEach(() => vi.unstubAllGlobals());

describe('a pay run', () => {
  it('corrects a payslip and sends only what was typed', async () => {
    const page = await renderModulePage(<PayRunPage />, { ...at, permissions: all, api: { [`GET /payroll/runs/${id(1)}`]: run, [`PUT /payroll/slips/${id(2)}`]: run } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Correct' }));
    const form = within(await screen.findByRole('dialog'));
    await user.clear(form.getByLabelText(/^Days without pay/));
    await user.type(form.getByLabelText(/^Days without pay/), '1.5');
    await user.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(page.sent()[0]?.body).toMatchObject({ unpaidDays: '1.5', professionalTax: '200.00', extraNote: null, version: 4 }));
  });

  it('asks before approving and shows why the server refused', async () => {
    const page = await renderModulePage(<PayRunPage />, {
      ...at,
      permissions: all,
      api: { [`GET /payroll/runs/${id(1)}`]: run, [`POST /payroll/runs/${id(1)}/approve`]: () => refusal(409, 'CONFLICT', 'PAYROLL_NET_NEGATIVE', { params: { name: 'Asha' } }) },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Approve' }));
    expect(page.sent()).toHaveLength(0);
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText(/deductions of Asha are more than the pay/)).toBeInTheDocument();
    expect(page.sent()[0]?.body).toEqual({ version: 7 });
  });

  it('offers payment only after approval and only to someone who may approve', async () => {
    const approved = { ...run, status: 'approved' as const };
    await renderModulePage(<PayRunPage />, { ...at, permissions: ['payroll.view'], api: { [`GET /payroll/runs/${id(1)}`]: approved } });
    expect(await screen.findByText('To pay')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Record payment' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Correct' })).not.toBeInTheDocument();
  });
});

it('shows a payslip without its zero lines', async () => {
  await renderModulePage(<PayslipPage />, {
    path: `/payroll/slips/${id(2)}`,
    route: '/payroll/slips/:id',
    permissions: all,
    api: { [`GET /payroll/slips/${id(2)}`]: { ...slip, company: 'Demo', month: '2026-06', status: 'approved', designation: null, department: null, joinedOn: '2025-04-01', pan: null, uan: null, esiNumber: null, bankAccount: null } },
  });
  expect(await screen.findByText('Demo')).toBeInTheDocument();
  expect(screen.getByText('27 of 30')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Print' })).toBeInTheDocument();
  expect(screen.queryByText('Income tax')).not.toBeInTheDocument();
});

it('sets the first pay from the joining date and adds it up while typing', async () => {
  const employee: EmployeeDetail = {
    id: id(3), code: 'EMP-00001', name: 'Asha', designation: null, department: null, joinedOn: '2025-04-01', leftOn: null, monthlyPay: null, version: 1, phone: null, email: null, pan: null, uan: null, esiNumber: null,
    bankAccount: null, ifsc: null, pfOn: true, pfFullPay: false, pensionOn: true, esiOn: false, professionalTax: '0.00', incomeTax: '0.00', pay: [], slips: [],
  };
  const page = await renderModulePage(<EmployeePage />, {
    path: `/payroll/employees/${id(3)}`,
    route: '/payroll/employees/:id',
    permissions: all,
    api: { [`GET /payroll/employees/${id(3)}`]: employee, [`POST /payroll/employees/${id(3)}/pay`]: employee },
  });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Set pay' }));
  const form = within(await screen.findByRole('dialog'));
  await user.type(form.getByLabelText(/^Basic pay/), '20000');
  await user.type(form.getByLabelText(/^House rent/), '8000');
  expect(form.getByText('₹28,000.00')).toBeInTheDocument();
  await user.click(form.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(page.sent()[0]?.body).toMatchObject({ effectiveFrom: '2025-04-01', basic: '20000.00', hra: '8000.00' }));
});
