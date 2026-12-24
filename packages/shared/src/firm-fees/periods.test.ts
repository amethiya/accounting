import { describe, expect, it } from 'vitest';

import { setFirmFeesBody } from './contracts.js';
import { addMonths, feePeriodIn } from './periods.js';

const fee = (frequency: 'monthly' | 'quarterly' | 'yearly', startMonth: string, endMonth: string | null = null) => ({ frequency, startMonth, endMonth });

describe('feePeriodIn', () => {
  it('bills a monthly fee every month from its first to its last', () => {
    const f = fee('monthly', '2026-04', '2026-06');
    expect(['2026-03', '2026-04', '2026-06', '2026-07'].map((m) => feePeriodIn(f, m)?.to ?? null)).toEqual([null, '2026-04-30', '2026-06-30', null]);
  });
  it('bills a quarterly fee in the first month of each quarter, counted from its start', () => {
    const f = fee('quarterly', '2026-11');
    expect(feePeriodIn(f, '2026-11')).toEqual({ from: '2026-11-01', to: '2027-01-31' });
    expect(feePeriodIn(f, '2026-12')).toBeNull();
    expect(feePeriodIn(f, '2027-02')).toEqual({ from: '2027-02-01', to: '2027-04-30' });
  });
  it('bills a yearly fee once a year and knows leap years', () => {
    expect(feePeriodIn(fee('yearly', '2023-03'), '2027-03')).toEqual({ from: '2027-03-01', to: '2028-02-29' });
    expect(feePeriodIn(fee('yearly', '2023-03'), '2027-04')).toBeNull();
  });
  it('steps across years both ways', () => {
    expect([addMonths('2026-01', -1), addMonths('2026-12', 1), addMonths('2026-05', -12)]).toEqual(['2025-12', '2027-01', '2025-05']);
  });
});

describe('setFirmFeesBody', () => {
  const body = { clients: [{ companyId: '00000000-0000-4000-8000-000000000001', version: 0 }], amount: '1500', frequency: 'monthly', startMonth: '2026-04', endMonth: null, description: null };
  it.each([
    ['a fee of nothing', { amount: '0.00' }],
    ['a minus fee', { amount: '-5' }],
    ['a last month before the first', { endMonth: '2026-03' }],
    ['the same client twice', { clients: [body.clients[0], body.clients[0]] }],
    ['a month that does not exist', { startMonth: '2026-13' }],
  ])('refuses %s', (_name, over) => {
    expect(setFirmFeesBody.safeParse(body).success).toBe(true);
    expect(setFirmFeesBody.safeParse({ ...body, ...over }).success).toBe(false);
  });
});
