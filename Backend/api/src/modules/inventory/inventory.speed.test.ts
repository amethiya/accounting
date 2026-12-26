import { describe, expect, it } from 'vitest';

import { speedOf } from './inventory.speed.js';

const base = { days: 30, fastDays: 30, slowDays: 90 };
describe('speedOf', () => {
  it.each([
    ['fast: 30 a month, 30 left', '30', '30', 'fast', 30],
    ['normal: 30 a month, 31 left', '30', '31', 'normal', 31],
    ['still normal at the slow limit', '30', '90', 'normal', 90],
    ['slow past the limit', '30', '91', 'slow', 91],
    ['stock below zero lasts no days', '30', '-4', 'fast', 0],
  ])('%s', (_name, outward, closing, speed, daysLeft) => {
    expect(speedOf({ ...base, outward, closing })).toMatchObject({ speed, daysLeft });
  });
  it('does not move when nothing went out, or more came back than left', () => {
    expect(speedOf({ ...base, outward: '0', closing: '5' })).toEqual({ perDay: '0.0000', daysLeft: null, speed: 'not_moving' });
    expect(speedOf({ ...base, outward: '-2', closing: '5' }).speed).toBe('not_moving');
  });
});
