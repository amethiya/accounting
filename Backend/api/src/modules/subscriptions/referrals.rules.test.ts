import { normalizeReferralCode, REFERRAL_CODE_PATTERN, referralCode, referralSettingsRequest, websiteLeadCreate } from '@books/shared';
import { describe, expect, it } from 'vitest';

import { creditForBill, newReferralCode, shortName } from './referrals.rules.js';

describe('refer and earn rules', () => {
  it('makes codes without letters that look alike', () => {
    for (let i = 0; i < 200; i += 1) expect(newReferralCode()).toMatch(REFERRAL_CODE_PATTERN);
  });

  it('reads a code the way people type it', () => {
    expect(normalizeReferralCode(' abcd-ef23 ')).toBe('ABCDEF23');
    expect(referralCode.parse('abcd ef23')).toBe('ABCDEF23');
    expect(referralCode.safeParse('ABCDEF10').success).toBe(false);
  });

  it.each([
    ['500.00', '2000.00', '500.00'],
    ['2500.00', '2000.00', '2000.00'],
    ['0.00', '2000.00', '0.00'],
    ['0.30', '0.10', '0.10'],
  ])('credit %s on a bill of %s pays %s', (balance, total, expected) => {
    expect(creditForBill(balance, total)).toBe(expected);
  });

  it('shortens names, in any script', () => {
    expect(shortName('Sharma Traders')).toBe('Sha•••');
    expect(shortName('A1')).toBe('A1•••');
  });

  it('refuses a programme that is on and gives nothing, and rewards over the ceiling', () => {
    const ok = { enabled: true, referrerReward: '500', friendReward: '0', version: 1 };
    expect(referralSettingsRequest.safeParse(ok).success).toBe(true);
    expect(referralSettingsRequest.safeParse({ ...ok, referrerReward: '0' }).success).toBe(false);
    expect(referralSettingsRequest.safeParse({ ...ok, enabled: false, referrerReward: '0' }).success).toBe(true);
    expect(referralSettingsRequest.safeParse({ ...ok, referrerReward: '100000.01' }).success).toBe(false);
    expect(referralSettingsRequest.safeParse({ ...ok, friendReward: '-5' }).success).toBe(false);
  });

  it('never lets a wrong code stop somebody asking for a demo', () => {
    const lead = { name: 'A', email: 'a@example.com', audience: 'business', consent: true, consentVersion: '1' };
    expect(websiteLeadCreate.parse({ ...lead, referralCode: 'abcdef23' }).referralCode).toBe('ABCDEF23');
    expect(websiteLeadCreate.parse({ ...lead, referralCode: '<script>' }).referralCode).toBeUndefined();
  });
});
