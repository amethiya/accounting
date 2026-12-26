import type { BarcodeLookup } from '@books/shared';
import { describe, expect, it } from 'vitest';

import { OWN_UNIT, inUnit, lineUnitsBody, stockQuantityText, unitsFromView, withQuantity, withScanned } from './lineUnits.js';

const second = { unit: 'BOX', factor: '12' };
const item = { id: 'a', unit: 'PCS', second, offer: { buy: '10', free: '1' } };
const line = (over: object = {}) => ({ item: null as typeof item | null, quantity: '', rate: '', sourceLineId: '', ...OWN_UNIT, ...over });
const found = (over: object = {}) => ({ kind: 'piece', item: { id: 'a', unit: 'PCS' }, unit: 'PCS', unitFactor: '1', quantity: '1', ...over }) as unknown as BarcodeLookup;
const make = () => line({ item, rate: '10' });
const blank = (l: { item: unknown }) => l.item === null;

describe('the unit of a line', () => {
  it('takes the price along', () => {
    expect(inUnit(line({ quantity: '10', rate: '10' }), item, 'BOX')).toEqual({ unit: 'BOX', unitFactor: '12', rate: '120', freeQuantity: '1' });
  });
  it('is sent only when it is the second one', () => {
    expect(lineUnitsBody(OWN_UNIT)).toEqual({});
    expect(lineUnitsBody({ unit: 'BOX', unitFactor: '12', freeQuantity: '1', freeTyped: false })).toEqual({ unit: 'BOX', freeQuantity: '1' });
  });
  it('comes back from a saved document', () => {
    const saved = unitsFromView({ quantity: '10.0000', item: { unit: 'BOX' }, unitFactor: '12.0000', stockUnit: 'PCS', freeQuantity: '2.0000', offer: item.offer });
    expect(saved).toMatchObject({ ownUnit: 'PCS', line: { unit: 'BOX', freeQuantity: '2', freeTyped: true } });
    expect(stockQuantityText({ quantity: '10', freeQuantity: '2', unitFactor: '12' })).toBe('144');
  });
});

describe('free goods', () => {
  it('follow the offer until the person types them, and only when the company uses them', () => {
    expect(withQuantity(OWN_UNIT, item, '20', true)).toEqual({ quantity: '20', freeQuantity: '2' });
    expect(withQuantity({ ...OWN_UNIT, freeTyped: true }, item, '20', true)).toEqual({ quantity: '20' });
    expect(withQuantity(OWN_UNIT, item, '20', false)).toEqual({ quantity: '20' });
  });
});

describe('a scan', () => {
  it('fills the empty line, then adds to it', () => {
    const once = withScanned([line()], found(), make, blank, true);
    expect(once).toMatchObject([{ quantity: '1', rate: '10' }]);
    expect(withScanned(once, found(), make, blank, true)).toMatchObject([{ quantity: '2' }]);
  });
  it('of a box starts its own line at the price of a box', () => {
    const lines = withScanned([make()].map((l) => ({ ...l, quantity: '3' })), found({ kind: 'box', unit: 'BOX', unitFactor: '12' }), make, blank, false);
    expect(lines).toMatchObject([{ unit: '', quantity: '3' }, { unit: 'BOX', quantity: '1', rate: '120' }]);
  });
  it('leaves a line of another document alone', () => {
    expect(withScanned([line({ item, quantity: '3', sourceLineId: 'x' })], found(), make, blank, false)).toHaveLength(2);
  });
});
