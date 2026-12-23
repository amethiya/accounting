import { describe, expect, it } from 'vitest';

import { COMPANY_STATES, INDIAN_STATES, PARTY_STATES, PLACE_OF_SUPPLY_CODES } from './indian-states.js';

/**
 * T-0311/WP-A/D7 — data shape only. `packages/shared` has no company/tenant
 * concept to exercise, so this is a plain unit test, not an integration one.
 */
describe('INDIAN_STATES (T-0311 D7, T-1301 D6)', () => {
  it('has exactly 39 entries: 36 states and union territories plus the special codes 96, 97 and 99', () => {
    expect(INDIAN_STATES).toHaveLength(39);
    expect(INDIAN_STATES.filter((s) => s.kind === 'special').map((s) => s.code)).toEqual(['96', '97', '99']);
  });

  it('every code is a unique, exactly-two-digit string', () => {
    for (const state of INDIAN_STATES) {
      expect(state.code).toMatch(/^\d{2}$/);
    }
    const codes = INDIAN_STATES.map((s) => s.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('is sorted ascending by code', () => {
    const codes = INDIAN_STATES.map((s) => s.code);
    const sorted = [...codes].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    expect(codes).toEqual(sorted);
  });

  it('excludes the superseded codes 25 and 28 (Q-GST-09 A)', () => {
    const codes = INDIAN_STATES.map((s) => s.code);
    expect(codes).not.toContain('25');
    expect(codes).not.toContain('28');
  });

  it('offers a company real states only, a party 96 and 97 too, and never 99', () => {
    const companyCodes = COMPANY_STATES.map((s) => s.code);
    expect(companyCodes).toHaveLength(36);
    for (const special of ['96', '97', '99']) expect(companyCodes).not.toContain(special);

    for (const codes of [PARTY_STATES.map((s) => s.code), PLACE_OF_SUPPLY_CODES]) {
      expect(codes).toHaveLength(38);
      expect(codes).toEqual(expect.arrayContaining(['96', '97']));
      expect(codes).not.toContain('99');
    }
  });

  it('every name is non-empty and unique', () => {
    for (const state of INDIAN_STATES) {
      expect(state.name.length).toBeGreaterThan(0);
    }
    const names = INDIAN_STATES.map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
  });
});
