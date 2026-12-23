import type { TdsSection } from '@books/shared';
import { describe, expect, it } from 'vitest';

import { parseTdsPeriod, tdsYearOptions } from './period.js';
import { previewRate, sectionsFor } from './section.js';

const period = (query: string, today = '2026-12-23') => parseTdsPeriod(new URLSearchParams(query), today);

describe('parseTdsPeriod (T-4902)', () => {
  it('opens on tax deducted in the current quarter', () => {
    expect(period('')).toEqual({ kind: 'tds', taxYear: 2026, quarter: 'Q3' });
  });
  it('puts January to March in the year that began the April before', () => {
    expect(period('', '2027-02-10')).toEqual({ kind: 'tds', taxYear: 2026, quarter: 'Q4' });
  });
  it('reads the address', () => {
    expect(period('kind=tcs&year=2026&quarter=Q1', '2027-06-01')).toEqual({ kind: 'tcs', taxYear: 2026, quarter: 'Q1' });
  });
  it.each(['kind=x&year=2025&quarter=Q9', 'year=2027', 'year=abc'])('falls back when the address is wrong: %s', (query) => {
    expect(period(query)).toEqual({ kind: 'tds', taxYear: 2026, quarter: 'Q3' });
  });
});

it('offers every year from the first one, newest first', () => {
  expect(tdsYearOptions('2026-12-23')).toEqual([2026]);
  expect(tdsYearOptions('2028-05-01')).toEqual([2028, 2027, 2026]);
});

const section = (over: Partial<TdsSection>): TdsSection => ({
  code: '1023', kind: 'tds', name: 'Contract work', statuteRef: '', oldSection: '', rate: '1.0000', noPanFloor: '20.0000', thresholdMode: 'aggregate',
  thresholdSingle: null, thresholdAggregate: null, payeeClass: 'any', effectiveFrom: '2026-04-01', ...over,
});

describe('payment types on offer (T-4902)', () => {
  const all = [section({ code: 'person', payeeClass: 'individual_huf' }), section({ code: 'firm', payeeClass: 'other' }), section({ code: 'rent' }), section({ code: 'scrap', kind: 'tcs' })];
  const codes = (pan: string | null) => sectionsFor(all, 'tds', pan).map((s) => s.code);

  it('follows the kind of payee in the PAN, and offers both without one', () => {
    expect(codes('AAAPA1234A')).toEqual(['person', 'rent']);
    expect(codes('AAAFA1234A')).toEqual(['firm', 'rent']);
    expect(codes(null)).toEqual(['person', 'firm', 'rent']);
  });
  it('previews the higher rate without a PAN', () => {
    expect(Number(previewRate(section({}), 'AAAPA1234A'))).toBe(1);
    expect(Number(previewRate(section({}), null))).toBe(20);
  });
});
