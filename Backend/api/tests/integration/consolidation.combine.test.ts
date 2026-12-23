import { Decimal } from 'decimal.js';
import { describe, expect, it } from 'vitest';

import { combineSection, debitCreditTotals, figures, type SourceSection } from '../../src/modules/consolidation/consolidation.combine.js';

/** T-5303: the arithmetic of a combined statement, without a database. */
const section = (prefix: string, rows: SourceSection['rows'], keys: Record<string, string>): SourceSection => ({
  rows,
  systemKeyOf: new Map(Object.entries(keys).map(([id, key]) => [`${prefix}${id}`, key])),
});

describe('combined statements', () => {
  const first = section('a', [
    { id: 'a1', parentId: null, name: 'Current Assets', amount: '300.00' },
    { id: 'a2', parentId: 'a1', name: 'Debtors, renamed', amount: '200.00' },
    { id: 'a3', parentId: 'a1', name: 'Staff Advances', amount: '100.00' },
  ], { 1: 'current_assets', 2: 'sundry_debtors' });
  const second = section('b', [
    { id: 'b1', parentId: null, name: 'Current Assets', amount: '0.30' },
    { id: 'b3', parentId: 'b1', name: ' staff advances', amount: '0.10' },
    { id: 'b2', parentId: 'b1', name: 'Sundry Debtors', amount: '0.20' },
    { id: 'stock-closing', parentId: null, name: 'Closing Stock', labelKey: 'row.closingStock', amount: '5.00' },
  ], { 1: 'current_assets', 2: 'sundry_debtors' });

  it('matches standard groups by key and own groups by name under the same parent', () => {
    const { rows, amounts } = combineSection([first, second], new Map());
    expect(rows.map((r) => [r.name, r.depth, ...r.amounts, r.total])).toEqual([
      ['Current Assets', 0, '300.00', '0.30', '300.30'],
      ['Sundry Debtors', 1, '200.00', '0.20', '200.20'],
      ['Staff Advances', 1, '100.00', '0.10', '100.10'],
      ['Closing Stock', 0, '0.00', '5.00', '5.00'],
    ]);
    expect(amounts.map(String)).toEqual(['300', '5.3']);
  });

  it('counts an adjustment in its group and every group above it, once in the total', () => {
    const { rows, adjustment } = combineSection([first, second], new Map([['sundry_debtors', new Decimal('-50')]]));
    expect(rows.find((r) => r.key === 'sundry_debtors')).toMatchObject({ adjustment: '-50.00', total: '150.20' });
    expect(rows.find((r) => r.key === 'current_assets')).toMatchObject({ adjustment: '-50.00', total: '250.30' });
    expect(adjustment.toFixed(2)).toBe('-50.00');
  });

  it('makes the row, with its parents, when no company has a figure there', () => {
    const { rows } = combineSection([{ rows: [], systemKeyOf: new Map() }], new Map([['sundry_creditors', new Decimal('10')]]));
    expect(rows.map((r) => [r.key, r.depth, r.total])).toEqual([['current_liabilities', 0, '10.00'], ['sundry_creditors', 1, '10.00']]);
  });

  it('splits signed closing figures into debit and credit totals', () => {
    const tb = combineSection([section('a', [
      { id: 'a1', parentId: null, name: 'Current Assets', amount: '70.00' },
      { id: 'a2', parentId: null, name: 'Sales Accounts', amount: '-70.00' },
    ], { 1: 'current_assets', 2: 'sales_accounts' })], new Map());
    expect(debitCreditTotals(tb)).toEqual({ debit: figures([new Decimal(70)], new Decimal(0)), credit: figures([new Decimal(70)], new Decimal(0)) });
  });
});
