import { describe, expect, it } from 'vitest';

import { boxCount, packedByLine, packingTotalsOf, putPackingListBody } from './packing.js';
import { DEFAULT_PRINT_DESIGN, PRINT_PARTS, printDesign } from '../settings/print-design.js';

const A = '00000000-0000-4000-8000-000000000001';
const box = { boxFrom: 1, boxTo: 4, packageType: 'carton' as const, items: [{ lineId: A, quantity: '2.5' }] };
const body = (over: object) => putPackingListBody.safeParse({ expectedVersion: 0, boxes: [{ ...box, ...over }] });

describe('packing list', () => {
  it('counts each box of a row', () => {
    expect(boxCount(box)).toBe(4);
    expect(packedByLine([box, { ...box, boxFrom: 5, boxTo: 5 }]).get(A)?.toString()).toBe('12.5');
  });
  it('adds weight and volume for every box, treating blanks as nothing', () => {
    const measured = { ...box, lengthCm: '60', widthCm: '40', heightCm: '40', netWeightKg: '12.5', grossWeightKg: '13.2' };
    expect(packingTotalsOf([measured, { boxFrom: 5, boxTo: 5, netWeightKg: '8' }])).toEqual({ boxes: 5, netWeightKg: '58.000', grossWeightKg: '52.800', volumeCbm: '0.384' });
  });
  it('refuses a range that runs backwards, a gross weight below the net, and an item listed twice', () => {
    expect(body({}).success).toBe(true);
    expect(body({ boxTo: 0 }).success).toBe(false);
    expect(body({ netWeightKg: '5', grossWeightKg: '4' }).error?.issues[0]?.path).toEqual(['boxes', 0, 'grossWeightKg']);
    expect(body({ items: [...box.items, ...box.items] }).success).toBe(false);
    expect(body({ items: [] }).success).toBe(false);
  });
});

describe('print design', () => {
  it('starts as the look the app shipped with, with every part printed', () => {
    expect(DEFAULT_PRINT_DESIGN).toMatchObject({ layout: 'classic', color: null, textSize: 'normal' });
    expect(PRINT_PARTS.every((p) => DEFAULT_PRINT_DESIGN.parts[p])).toBe(true);
  });
  it('takes only full colour codes and known parts', () => {
    expect(printDesign.safeParse({ color: '#1E3A6E' }).success).toBe(true);
    expect(printDesign.safeParse({ color: 'red;}body{' }).success).toBe(false);
    expect(printDesign.safeParse({ parts: { hsn: false } }).success).toBe(false);
  });
});
