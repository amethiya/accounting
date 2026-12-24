import type { PayrollRates } from '@books/shared';
import { describe, expect, it } from 'vitest';

import { esiPeriodStart, monthBounds, payslip, pfAdminCharge, pfWage, type SlipInput } from './payroll.compute.js';

const rate = (effectiveFrom: string, pfCeiling: string): PayrollRates => ({
  effectiveFrom, pfCeiling, pfEmployeeRate: '12', pfEmployerRate: '12', pensionRate: '8.33', pfInsuranceRate: '0.5', pfAdminRate: '0.5', pfAdminMinimum: '500',
  esiCeiling: '21000', esiEmployeeRate: '0.75', esiEmployerRate: '3.25', esiExemptDailyWage: '176',
});
const rates = [rate('2019-07-01', '15000'), rate('2026-09-17', '25000')];
const pay = (basic: string, hra = '0', conveyance = '0', special = '0', effectiveFrom = '2025-04-01') => ({ effectiveFrom, basic, hra, conveyance, special });
const slip = (over: Partial<SlipInput> = {}) =>
  payslip({
    month: '2026-06', joinedOn: '2025-04-01', leftOn: null, pay: [pay('20000', '8000', '2000')], rates, wageRule: 'basic_only', pfOn: true, pfFullPay: false, pensionOn: true, esiOn: false, esiCovered: false,
    unpaidDays: '0', extraPay: '0', professionalTax: '0', incomeTax: '0', otherDeduction: '0', ...over,
  })!;

describe('payslip', () => {
  it('stops PF at the legal limit and splits the employer share into pension and PF', () => {
    expect(slip()).toMatchObject({ gross: '30000.00', pfWages: '15000.00', pfEmployee: '1800.00', pension: '1250.00', pfEmployer: '550.00', pfInsurance: '75.00', net: '28200.00' });
  });
  it('uses the raised limit from its date, and both limits in the month it changed', () => {
    expect(slip({ month: '2026-10', pay: [pay('40000')] })).toMatchObject({ pfWages: '25000.00', pfEmployee: '3000.00', pension: '2083.00', pfEmployer: '917.00' });
    expect(slip({ month: '2026-09', pay: [pay('40000')] }).pfWages).toBe('19667.00');
  });
  it('pays PF on the whole wage when asked, but pension only up to the limit', () => {
    expect(slip({ pfFullPay: true })).toMatchObject({ pfWages: '20000.00', pfEmployee: '2400.00', pension: '1250.00', pfEmployer: '1150.00' });
    expect(slip({ pensionOn: false })).toMatchObject({ pension: '0.00', pfEmployer: '1800.00' });
  });
  it('pays only the days worked: unpaid leave, joining and leaving part way', () => {
    expect(slip({ unpaidDays: '1.5' })).toMatchObject({ basic: '19000.00', hra: '7600.00', gross: '28500.00' });
    expect(slip({ joinedOn: '2026-06-16' })).toMatchObject({ employedDays: 15, basic: '10000.00' });
    expect(slip({ leftOn: '2026-06-03' })).toMatchObject({ employedDays: 3, basic: '2000.00' });
    expect(payslip({ ...input(), leftOn: '2026-05-31' })).toBeNull();
    expect(payslip({ ...input(), pay: [pay('1', '0', '0', '0', '2026-07-01')] })).toBeNull();
  });
  it('mixes old and new pay when it changes in the month', () => {
    expect(slip({ pay: [pay('15000'), pay('30000', '0', '0', '0', '2026-06-11')] }).basic).toBe('25000.00');
  });
  it('covers ESI up to its limit, rounds up, and keeps a covered person to the end of the half year', () => {
    const esi = { pfOn: false, esiOn: true, pay: [pay('15010', '5000', '900')] };
    expect(slip(esi)).toMatchObject({ esiWages: '20010.00', esiEmployee: '151.00', esiEmployer: '651.00' });
    const raised = { ...esi, pay: [pay('30000')] };
    expect(slip(raised).esiWages).toBe('0.00');
    expect(slip({ ...raised, esiCovered: true }).esiWages).toBe('30000.00');
  });
  it('takes no ESI from a person paid 176 a day or less, though the employer still pays', () => {
    expect(slip({ pfOn: false, esiOn: true, pay: [pay('5280')] })).toMatchObject({ esiEmployee: '0.00', esiEmployer: '172.00' });
  });
  it('adds extra pay without raising PF, and takes the deductions off', () => {
    expect(slip({ extraPay: '5000', professionalTax: '200', incomeTax: '1000', otherDeduction: '2000' })).toMatchObject({ gross: '35000.00', pfWages: '15000.00', net: '30000.00' });
  });
});
const input = (): SlipInput => ({
  month: '2026-06', joinedOn: '2025-04-01', leftOn: null, pay: [pay('20000')], rates, wageRule: 'labour_code', pfOn: true, pfFullPay: false, pensionOn: true, esiOn: false, esiCovered: false,
  unpaidDays: '0', extraPay: '0', professionalTax: '0', incomeTax: '0', otherDeduction: '0',
});

describe('wage rule and calendar', () => {
  it('counts allowances above half of the pay as wages under the labour code', () => {
    expect(pfWage(pay('10000', '18000', '2000'), 'labour_code').toString()).toBe('15000');
    expect(pfWage(pay('20000', '8000', '2000', '5000'), 'labour_code').toString()).toBe('25000');
    expect(pfWage(pay('10000', '18000', '2000'), 'basic_only').toString()).toBe('10000');
  });
  it('knows month ends and ESI half years', () => {
    expect(monthBounds('2028-02')).toEqual({ start: '2028-02-01', end: '2028-02-29', days: 29 });
    expect([esiPeriodStart('2026-04'), esiPeriodStart('2026-12'), esiPeriodStart('2027-03')]).toEqual(['2026-04-01', '2026-10-01', '2026-10-01']);
  });
  it('charges the PF running cost with its minimum, and nothing without PF', () => {
    expect([pfAdminCharge('15000', '0.5', '500'), pfAdminCharge('200000', '0.5', '500'), pfAdminCharge('0', '0.5', '500')].map(String)).toEqual(['500', '1000', '0']);
  });
});
