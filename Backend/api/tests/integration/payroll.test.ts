import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startHarness, type Harness, type TestCompany } from './helpers/specialist.js';

let h: Harness;
let c: TestCompany;
let cash: string;
let asha: { id: string; version: number; [k: string]: unknown };
let run: { id: string; version: number; slips: { id: string; version: number; employee: { id: string } }[]; [k: string]: unknown };

let people = 1233;
/** Everyone gets a PAN of their own: abcde1234f, abcde1235f and so on. */
const person = (over: object = {}) => ({ name: 'Asha', joinedOn: '2025-04-01', pfOn: true, professionalTax: '200', pan: `abcde${(people += 1)}f`, ...over });
const pay = (over: object = {}) => ({ effectiveFrom: '2025-04-01', basic: '20000', hra: '8000', conveyance: '2000', special: '0', ...over });
const slip = (over: object = {}) => ({ unpaidDays: '0', extraPay: '0', professionalTax: '200', incomeTax: '1000', otherDeduction: '500', deductionNote: 'Advance', ...over });

beforeAll(async () => {
  h = await startHarness();
  c = await h.company(['payroll']);
  cash = await c.ledgerId('Cash');
}, 60_000);
afterAll(() => h.close());

describe('payroll', () => {
  it('is closed while the feature is off and to a role without it', async () => {
    expect((await (await h.company([])).get('/payroll/runs')).body.error.reason).toBe('MODULE_FEATURE_DISABLED');
    expect((await (await h.as('sales-user')).get('/payroll/employees')).body.error.reason).toBe('RBAC_PERMISSION_MISSING');
  });

  it('adds people, numbers them and checks their details', async () => {
    asha = await c.ok(c.post('/payroll/employees', person()));
    expect(asha).toMatchObject({ code: 'EMP-00001', pan: 'ABCDE1234F', monthlyPay: null });
    const wrong = await c.post('/payroll/employees', person({ pan: 'X', uan: '12', ifsc: 'bad', leftOn: '2024-01-01' }));
    expect(Object.keys(wrong.body.error.fieldIssues).sort()).toEqual(['ifsc', 'leftOn', 'pan', 'uan']);
    expect((await c.post('/payroll/employees', person({ code: 'emp-00001' }))).body.error.reason).toBe('MODULE_NAME_TAKEN');
    expect((await c.post('/payroll/employees', person({ pan: 'ABCDE1234F' }))).body.error.fieldIssues).toEqual({ pan: [{ code: 'ALREADY_EXISTS' }] });
  });

  it('refuses a run with nobody to pay or a month to come', async () => {
    expect((await c.post('/payroll/runs', { month: '2026-06' })).body.error.reason).toBe('PAYROLL_NOBODY_TO_PAY');
    expect(Object.keys((await c.post('/payroll/runs', { month: '2099-01' })).body.error.fieldIssues)).toEqual(['month']);
  });

  it('works the month out from pay and the rates in force', async () => {
    asha = await c.ok(c.post(`/payroll/employees/${asha.id}/pay`, pay()));
    expect(asha['monthlyPay']).toBe('30000.00');
    run = await c.ok(c.post('/payroll/runs', { month: '2026-06' }));
    expect(run).toMatchObject({ status: 'draft', people: 1, gross: '30000.00', pfAdmin: '500.00', net: '28000.00' });
    expect(run.slips[0]).toMatchObject({ pfWages: '15000.00', pfEmployee: '1800.00', pension: '1250.00', pfEmployer: '550.00', professionalTax: '200.00' });
    expect((await c.post('/payroll/runs', { month: '2026-06' })).body.error.reason).toBe('PAYROLL_MONTH_EXISTS');
  });

  it('corrects one payslip and keeps the correction when someone joins', async () => {
    const id = run.slips[0]!.id;
    expect(Object.keys((await c.put(`/payroll/slips/${id}`, slip({ unpaidDays: '31', version: run.slips[0]!.version }))).body.error.fieldIssues)).toEqual(['unpaidDays']);
    run = await c.ok(c.put(`/payroll/slips/${id}`, slip({ unpaidDays: '3', version: run.slips[0]!.version })));
    expect(run.slips[0]).toMatchObject({ basic: '18000.00', gross: '27000.00', net: '23500.00', deductions: '3500.00' });
    const ravi = await c.ok(c.post('/payroll/employees', person({ name: 'Ravi', pfOn: false, esiOn: true, professionalTax: '0', joinedOn: '2026-06-16' })));
    await c.ok(c.post(`/payroll/employees/${ravi.id}/pay`, pay({ basic: '16000', hra: '0', conveyance: '0', effectiveFrom: '2026-06-16' })));
    run = await c.ok(c.post(`/payroll/runs/${run.id}/refresh`, { version: run.version }));
    expect(run.slips).toHaveLength(2);
    expect(run.slips[0]).toMatchObject({ gross: '27000.00', deductionNote: 'Advance' });
    expect(run.slips[1]).toMatchObject({ gross: '8000.00', esiEmployee: '60.00', esiEmployer: '260.00', net: '7940.00' });
  });

  it('will not approve a payslip below zero', async () => {
    const [first] = run.slips;
    run = await c.ok(c.put(`/payroll/slips/${first!.id}`, slip({ otherDeduction: '99999', version: first!.version })));
    expect((await c.post(`/payroll/runs/${run.id}/approve`, { version: run.version })).body.error.reason).toBe('PAYROLL_NET_NEGATIVE');
    run = await c.ok(c.put(`/payroll/slips/${first!.id}`, slip({ unpaidDays: '3', version: run.slips[0]!.version })));
  });

  it('posts one balanced entry on approval', async () => {
    run = await c.ok(c.post(`/payroll/runs/${run.id}/approve`, { version: run.version }));
    expect(run['status']).toBe('approved');
    expect(await c.balance('Salaries and Wages')).toBe('35000.00');
    // 1,250 pension + 550 PF + 75 insurance + 500 running charge + 260 ESI
    expect(await c.balance('Employer PF and ESI')).toBe('2635.00');
    expect(await c.balance('Salaries Payable')).toBe('-31440.00');
    expect(await c.balance('PF Payable')).toBe('-4175.00');
    expect(await c.balance('ESI Payable')).toBe('-320.00');
    expect(await c.balance('Salary Advances')).toBe('-500.00');
    expect(await c.outOfBalance()).toBe('0.00');
    expect((await c.put(`/payroll/slips/${run.slips[0]!.id}`, slip({ version: run.slips[0]!.version }))).body.error.reason).toBe('MODULE_STATE_INVALID');
    expect((await c.post(`/payroll/employees/${asha.id}/pay`, pay({ effectiveFrom: '2026-06-30' }))).body.error.reason).toBe('PAYROLL_MONTH_CLOSED');
  });

  it('pays salaries and PF once each, and undoes a payment before reopening', async () => {
    const out = (what: string) => ({ what, date: '2026-07-01', paidFromLedgerId: cash, reference: 'NEFT 1', version: run.version });
    run = await c.ok(c.post(`/payroll/runs/${run.id}/payments`, out('salary')));
    expect(await c.balance('Salaries Payable')).toBe('0.00');
    expect(await c.balance('Cash')).toBe('-31440.00');
    expect((await c.post(`/payroll/runs/${run.id}/payments`, out('salary'))).body.error.reason).toBe('PAYROLL_NOTHING_DUE');
    run = await c.ok(c.post(`/payroll/runs/${run.id}/payments`, out('pf')));
    expect(run['unpaid']).toBe('1520.00');
    expect((await c.post(`/payroll/runs/${run.id}/reopen`, { reason: 'x', version: run.version })).body.error.reason).toBe('PAYROLL_PAID_OUT');
    for (const due of run['dues'] as { payment: { id: string } | null }[]) {
      if (due.payment) run = await c.ok(c.post(`/payroll/payments/${due.payment.id}/undo`, { reason: 'Wrong account', version: run.version }));
    }
    run = await c.ok(c.post(`/payroll/runs/${run.id}/reopen`, { reason: 'Missed overtime', version: run.version }));
    expect(run).toMatchObject({ status: 'draft', voucherId: null });
    expect(await c.balance('Salaries and Wages')).toBe('0.00');
    expect(await c.balance('Cash')).toBe('0.00');
    run = await c.ok(c.post(`/payroll/runs/${run.id}/approve`, { version: run.version }));
  });

  it('keeps a person in ESI to the end of the half year after a raise', async () => {
    const ravi = run.slips[1]!.employee.id;
    await c.ok(c.post(`/payroll/employees/${ravi}/pay`, pay({ basic: '40000', effectiveFrom: '2026-07-01' })));
    const july = await c.ok(c.post('/payroll/runs', { month: '2026-07' }));
    expect(july.slips.find((s: { employee: { id: string } }) => s.employee.id === ravi).esiWages).not.toBe('0.00');
    const october = await c.ok(c.post('/payroll/runs', { month: '2026-10' }));
    expect(october.slips.find((s: { employee: { id: string } }) => s.employee.id === ravi).esiWages).toBe('0.00');
    expect((await c.ok(c.post(`/payroll/runs/${october.id}/cancel`, { version: october.version }))).id).toBe(october.id);
    expect((await c.ok(c.get('/payroll/runs'))).data.map((r: { month: string }) => r.month)).toEqual(['2026-07', '2026-06']);
  });

  it('gives the payslip, the wage rule and the totals by person', async () => {
    expect(await c.ok(c.get(`/payroll/slips/${run.slips[0]!.id}`))).toMatchObject({ month: '2026-06', status: 'approved', pan: 'ABCDE1234F', net: '23500.00' });
    const settings = await c.ok(c.get('/payroll/settings'));
    expect(settings).toMatchObject({ wageRule: 'labour_code' });
    expect(settings.rates[0]).toMatchObject({ effectiveFrom: '2026-09-17', pfCeiling: '25000.00' });
    expect((await c.ok(c.put('/payroll/settings', { wageRule: 'basic_only', version: settings.version }))).wageRule).toBe('basic_only');
    const report = await c.ok(c.get('/payroll/report?from=2026-04&to=2027-03'));
    expect(report.rows).toHaveLength(2);
    expect(report.total).toMatchObject({ gross: '35000.00', net: '31440.00', pf: '1800.00', employerShare: '2135.00' });
    expect((await c.get('/payroll/report?from=2026-04&to=2026-03')).status).toBe(400);
  });
});
