import { describe, expect, it } from 'vitest';

import { extraCostFor, findLoop, materialShare, neededFor, rollUp, unitCostOf, type Recipe } from './manufacturing.rules.js';

const recipe = (itemId: string, lines: Array<[string, string]>, over: Partial<Recipe> = {}): [string, Recipe] => [itemId, { itemId, makes: '1', extraCost: '0', lines: lines.map(([id, quantity]) => ({ itemId: id, quantity, wastePercent: '0' })), ...over }];

describe('quantities', () => {
  it('scales a batch and adds waste', () => {
    expect(neededFor({ makes: '10' }, { itemId: 'a', quantity: '5', wastePercent: '10' }, '4')).toBe('2.2000');
    expect(neededFor({ makes: '1000' }, { itemId: 'a', quantity: '0.0001', wastePercent: '0' }, '1')).toBe('0.0001');
    expect(extraCostFor({ makes: '3', extraCost: '100' }, '1')).toBe('33.33');
  });
});

describe('recipes made from other recipes', () => {
  const all = new Map([recipe('table', [['top', '1'], ['leg', '4']]), recipe('leg', [['wood', '2']], { makes: '4', extraCost: '8' })]);

  it('finds a loop at any depth, and none where there is none', () => {
    expect(findLoop(all, 'wood', ['table'])).toBe('table');
    expect(findLoop(all, 'leg', ['wood', 'leg'])).toBe('leg');
    expect(findLoop(all, 'chair', ['leg', 'top'])).toBeNull();
  });

  it('adds up cost through the levels, preferring the stock price', () => {
    const prices: Record<string, string> = { top: '100', wood: '10' };
    // One leg: (2 x 10 + 8) / 4 = 7.
    expect(rollUp(all, (id) => prices[id] ?? null, 'table')).toMatchObject({ missing: false });
    expect(rollUp(all, (id) => prices[id] ?? null, 'table').cost.toString()).toBe('128');
    expect(rollUp(all, (id) => ({ ...prices, leg: '9' })[id] ?? null, 'table').cost.toString()).toBe('136');
  });

  it('says when a price is unknown', () => {
    expect(rollUp(all, (id) => (id === 'top' ? '100' : null), 'table')).toMatchObject({ missing: true });
  });
});

describe('cost of finished goods', () => {
  it('takes a share for a part, and everything left at the end', () => {
    expect(materialShare({ used: '1000', absorbed: '0', left: '10', processed: '4', last: false })).toBe('400.00');
    expect(materialShare({ used: '1000', absorbed: '400', left: '6', processed: '3', last: true })).toBe('600.00');
    expect(materialShare({ used: '1000', absorbed: '400', left: '6', processed: '8', last: false })).toBe('600.00');
    expect(materialShare({ used: '100', absorbed: '120', left: '6', processed: '6', last: true })).toBe('0.00');
  });

  it('puts the cost of failed units on the good ones and gives credit for kept scrap', () => {
    expect(unitCostOf({ materials: '400', extra: '100', byproduct: '20', good: '3' })).toBe('160.0000');
    expect(unitCostOf({ materials: '400', extra: '0', byproduct: '0', good: '0' })).toBe('0.0000');
    expect(unitCostOf({ materials: '10', extra: '0', byproduct: '20', good: '1' })).toBe('0.0000');
  });
});
