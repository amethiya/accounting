import { describe, expect, it } from 'vitest';

import { filterTags, toApply } from './filterFields.js';
import type { FilterField, FilterFields } from './filterFields.js';

const STATUS: FilterField = { type: 'select', name: 'status', label: 'Status', options: [{ value: 'draft', label: 'Draft' }, { value: 'posted', label: 'Posted' }] };
const DATES: FilterField = { type: 'daterange', label: 'Date', from: 'dateFrom', to: 'dateTo' };
const range = (from?: string, to?: string) => `${from ?? '…'} to ${to ?? '…'}`;

describe('toApply', () => {
  it('hands over every filter of the panel, null when not in use', () => {
    expect(toApply([STATUS, DATES], { status: 'draft', dateFrom: '2026-04-01' }, {})).toEqual({ status: 'draft', dateFrom: '2026-04-01', dateTo: null });
  });

  it('leaves values alone that are not filters of the panel', () => {
    expect(toApply([STATUS], { status: 'draft', folder: 'bills' }, { folder: 'bills' })).toEqual({ status: 'draft' });
  });

  it('trims typed text and treats spaces as nothing', () => {
    const city: FilterField = { type: 'text', name: 'city', label: 'City' };
    expect(toApply([city], { city: ' Pune ' }, {})).toEqual({ city: 'Pune' });
    expect(toApply([city], { city: '   ' }, {})).toEqual({ city: null });
  });

  it('clears a filter that left the panel, and a choice no longer on offer', () => {
    const fields: FilterFields = ({ area }) => [
      { type: 'select', name: 'area', label: 'Area', options: [{ value: 'sales', label: 'Sales' }, { value: 'bank', label: 'Bank' }] },
      ...(area ? [{ type: 'select' as const, name: 'action', label: 'Action', options: [{ value: `${area}.edit`, label: 'Edit' }] }] : []),
    ];
    expect(toApply(fields, { action: 'sales.edit' }, { area: 'sales', action: 'sales.edit' })).toEqual({ area: null, action: null });
    expect(toApply(fields, { area: 'bank', action: 'sales.edit' }, { area: 'sales', action: 'sales.edit' })).toEqual({ area: 'bank', action: null });
  });
});

describe('a hidden field', () => {
  it('is neither tagged nor cleared by the panel', () => {
    const fields: FilterField[] = [STATUS, { type: 'checkbox', name: 'mine', label: 'Mine', hidden: true }];
    expect(filterTags(fields, { mine: 'true' }, range)).toEqual([]);
    expect(toApply(fields, { status: 'draft', mine: 'true' }, { mine: 'true' })).toEqual({ status: 'draft' });
  });
});

describe('filterTags', () => {
  it('words each filter in use and skips the rest', () => {
    const fields: FilterField[] = [
      STATUS,
      DATES,
      { type: 'multiselect', name: 'kind', label: 'Kind', options: [{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }] },
      { type: 'checkbox', name: 'overdue', label: 'Overdue' },
      { type: 'date', name: 'asOf', label: 'As of' },
      { type: 'custom', name: 'customerId', label: 'Customer', render: () => null, format: (id) => `Customer ${id}` },
      { type: 'text', name: 'city', label: 'City' },
    ];
    const values = { status: 'posted', dateFrom: '2026-04-01', dateTo: '2026-12-05', kind: 'a,b', overdue: 'true', asOf: '2026-03-31', customerId: '7' };
    expect(filterTags(fields, values, range)).toEqual([
      { names: ['status'], label: 'Status: Posted' },
      { names: ['dateFrom', 'dateTo'], label: 'Date: 01-04-2026 to 05-12-2026' },
      { names: ['kind'], label: 'Kind: Alpha, Beta' },
      { names: ['overdue'], label: 'Overdue' },
      { names: ['asOf'], label: 'As of: 31-03-2026' },
      { names: ['customerId'], label: 'Customer: Customer 7' },
    ]);
  });
});
