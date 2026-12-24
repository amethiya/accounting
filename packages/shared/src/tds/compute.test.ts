import { describe, expect, it } from 'vitest';

import {
  applyTdsLimit,
  tdsDepositDueDate,
  tdsLateInterest,
  tdsNoPanRate,
  tdsPayeeClassOf,
  tdsQuarterOf,
  tdsReturnDueDate,
  tdsTaxOn,
  tdsTaxYearOf,
  type TdsLimitDocument,
  type TdsLimitRule,
} from './compute.js';

const rule = (thresholdMode: TdsLimitRule['thresholdMode'], single: string | null, aggregate: string | null): TdsLimitRule => ({ thresholdMode, thresholdSingle: single, thresholdAggregate: aggregate });
const doc = (key: string, date: string, amount: string): TdsLimitDocument => ({ key, date, amount });
const taxable = (r: TdsLimitRule, docs: TdsLimitDocument[]): Record<string, [string, string | null]> =>
  Object.fromEntries([...applyTdsLimit(r, docs)].map(([k, v]) => [k, [v.taxable, v.liableOn]]));

describe('dates', () => {
  it('names the tax year and quarter', () => {
    expect([tdsTaxYearOf('2026-04-01'), tdsQuarterOf('2026-04-01')]).toEqual([2026, 'Q1']);
    expect([tdsTaxYearOf('2027-03-31'), tdsQuarterOf('2027-03-31')]).toEqual([2026, 'Q4']);
    expect(tdsQuarterOf('2026-12-31')).toBe('Q3');
  });
  it('knows when money and returns are due', () => {
    expect(tdsDepositDueDate('2026-04')).toBe('2026-05-07');
    expect(tdsDepositDueDate('2026-12')).toBe('2027-01-07');
    expect(tdsDepositDueDate('2027-03')).toBe('2027-04-30');
    expect(['Q1', 'Q2', 'Q3', 'Q4'].map((q) => tdsReturnDueDate(2026, q as 'Q1'))).toEqual(['2026-07-31', '2026-10-31', '2027-01-31', '2027-05-31']);
  });
  it('charges 1.5% for each month touched, only when late', () => {
    expect(tdsLateInterest('10000.00', '2026-04-20', '2026-05-07')).toBe('0.00');
    expect(tdsLateInterest('10000.00', '2026-04-20', '2026-05-08')).toBe('300.00');
    expect(tdsLateInterest('1000.00', '2026-12-10', '2027-01-08')).toBe('30.00');
    expect(tdsLateInterest('1000.00', '2027-03-31', '2027-04-30')).toBe('0.00');
  });
});

describe('rates', () => {
  it('uses the higher rate without a PAN', () => {
    expect(tdsNoPanRate('tds', '2.0000', '20')).toBe('20.0000');
    expect(tdsNoPanRate('tds', '0.1000', '5')).toBe('5.0000');
    expect(tdsNoPanRate('tcs', '1.0000', '5')).toBe('5.0000');
    expect(tdsNoPanRate('tcs', '15.0000', '5')).toBe('20.0000');
  });
  it('reads the holder from the PAN', () => {
    expect(tdsPayeeClassOf('ABCPD1234E')).toBe('individual_huf');
    expect(tdsPayeeClassOf('ABCHD1234E')).toBe('individual_huf');
    expect(tdsPayeeClassOf('ABCCD1234E')).toBe('other');
    expect(tdsPayeeClassOf('bad')).toBeNull();
    expect(tdsPayeeClassOf(null)).toBeNull();
  });
  it('rounds tax to whole rupees', () => {
    expect(tdsTaxOn('12345.00', '10')).toBe('1235.00');
    expect(tdsTaxOn('100.00', '0.1')).toBe('0.00');
  });
});

describe('limits', () => {
  it('none: tax from the first rupee', () => {
    expect(taxable(rule('none', null, null), [doc('a', '2026-04-02', '10')])).toEqual({ a: ['10.00', '2026-04-02'] });
  });
  it('aggregate: exactly at the limit is free; one rupee more taxes the whole year', () => {
    const r = rule('aggregate', null, '50000');
    expect(taxable(r, [doc('a', '2026-04-02', '30000'), doc('b', '2026-06-02', '20000')])).toEqual({ a: ['0.00', null], b: ['0.00', null] });
    expect(taxable(r, [doc('b', '2026-06-02', '20001'), doc('a', '2026-04-02', '30000'), doc('c', '2026-07-02', '1')])).toEqual({
      a: ['30000.00', '2026-06-02'],
      b: ['20001.00', '2026-06-02'],
      c: ['1.00', '2026-07-02'],
    });
  });
  it('single_or_aggregate: a large job is taxed alone on its own date, small ones once the year passes the limit', () => {
    const r = rule('single_or_aggregate', '30000', '100000');
    const docs = [doc('a', '2026-04-02', '30000'), doc('b', '2026-05-02', '30001')];
    expect(taxable(r, docs)).toEqual({ a: ['0.00', null], b: ['30001.00', '2026-05-02'] });
    expect(taxable(r, [...docs, doc('c', '2026-08-02', '29999'), doc('d', '2026-09-02', '20000')])).toEqual({
      a: ['30000.00', '2026-09-02'],
      b: ['30001.00', '2026-05-02'],
      c: ['29999.00', '2026-09-02'],
      d: ['20000.00', '2026-09-02'],
    });
  });
  it('monthly: each month stands alone', () => {
    expect(taxable(rule('monthly', null, '50000'), [doc('a', '2026-04-01', '50000'), doc('b', '2026-05-01', '30000'), doc('c', '2026-05-20', '30000')])).toEqual({
      a: ['0.00', null],
      b: ['30000.00', '2026-05-20'],
      c: ['30000.00', '2026-05-20'],
    });
  });
  it('excess: only the part above the limit', () => {
    expect(taxable(rule('excess', null, '5000000'), [doc('a', '2026-04-01', '4000000'), doc('b', '2026-05-01', '2000000'), doc('c', '2026-06-01', '100')])).toEqual({
      a: ['0.00', null],
      b: ['1000000.00', '2026-05-01'],
      c: ['100.00', '2026-06-01'],
    });
  });
  it('per_transaction: one sale at a time, in full', () => {
    expect(taxable(rule('per_transaction', '1000000', null), [doc('a', '2026-04-01', '1000000'), doc('b', '2026-04-01', '1000000.01')])).toEqual({
      a: ['0.00', null],
      b: ['1000000.01', '2026-04-01'],
    });
  });
});
