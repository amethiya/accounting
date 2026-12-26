import { describe, expect, it } from 'vitest';

import { addMonths, longTermFrom, replay, type TradeLike } from './shares.compute.js';

let seq = 0;
const t = (kind: TradeLike['kind'], date: string, quantity: string | null, total = '0', over: Partial<TradeLike> = {}): TradeLike => ({ id: `t${++seq}`, seq, kind, portfolio: 'investment', date, quantity, total, splitFrom: null, splitTo: null, ...over });

describe('how long shares were held', () => {
  it('counts whole months, and takes the last day of a shorter month', () => {
    expect(addMonths('2024-02-29', 12)).toBe('2025-02-28');
    expect(addMonths('2025-08-31', 6)).toBe('2026-02-28');
    expect(addMonths('2025-12-15', 24)).toBe('2027-12-15');
  });
  it('is long-term only after the period is over', () => {
    expect(longTermFrom('2025-04-10', 12)).toBe('2026-04-11');
  });
});

describe('matching sales to purchases', () => {
  it('takes the oldest first, and the pieces add up to the sale to the paisa', () => {
    const sale = t('sell', '2025-09-01', '3', '100');
    const r = replay([sale, t('buy', '2025-05-01', '1', '10'), t('buy', '2025-04-01', '1', '10'), t('buy', '2025-06-01', '4', '10')], 12);
    const pieces = r.matches.get(sale.id)!;
    expect(pieces.map((m) => [m.boughtOn, m.proceeds.toFixed(2), m.cost.toFixed(2)])).toEqual([['2025-04-01', '33.33', '10.00'], ['2025-05-01', '33.33', '10.00'], ['2025-06-01', '33.34', '2.50']]);
    expect(r.lots.map((l) => [l.quantity.toFixed(), l.cost.toFixed(2)])).toEqual([['3', '7.50']]);
  });
  it('lets shares bought on the day of a sale cover it, whatever was typed first', () => {
    const sale = t('sell', '2025-04-01', '1', '5');
    expect(replay([sale, t('buy', '2025-04-01', '1', '4')], 12).short).toBeNull();
  });
  it('splits before it sells, keeps the cost, and lets a part share go', () => {
    const r = replay([t('buy', '2025-04-01', '3', '30'), t('split', '2025-05-01', null, '0', { splitFrom: 2, splitTo: 1 })], 12);
    expect(r.lots.map((l) => [l.quantity.toFixed(), l.cost.toFixed(2)])).toEqual([['1.5', '30.00']]);
  });
  it('stops at the first sale without enough shares', () => {
    const sale = t('sell', '2025-05-01', '2', '5');
    expect(replay([t('buy', '2025-04-01', '1', '4'), sale], 12).short).toMatchObject({ saleId: sale.id });
  });
});
