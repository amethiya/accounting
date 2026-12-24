import { describe, expect, it } from 'vitest';

import { canReceiveEmail, emailToLoginId, hasPortalLook, isOwnLoginAsPassword, loginId, loginIdToEmail, mobileOf } from './index.js';

describe('login IDs', () => {
  it.each(['9876543210', '+91 98765 43210', '098765-43210', '919876543210'])('reads %s as the same mobile number', (typed) => {
    expect(mobileOf(typed)).toBe('9876543210');
    expect(emailToLoginId(loginIdToEmail(typed))).toBe('9876543210');
  });

  it.each(['1234567890', '98765', '98765432101', 'ravi@shop.in', ''])('does not read %s as a mobile number', (typed) => {
    expect(mobileOf(typed)).toBeNull();
  });

  it('keeps an email as it is, in small letters', () => {
    expect(loginIdToEmail(' Ravi@Shop.in ')).toBe('ravi@shop.in');
    expect(emailToLoginId('ravi@shop.in')).toBe('ravi@shop.in');
  });

  it('accepts an email or a mobile number and nothing else', () => {
    expect(loginId.parse('98765 43210')).toBe('9876543210@mobile.invalid');
    expect(loginId.parse('A@b.in')).toBe('a@b.in');
    for (const bad of ['', 'ravi', '12345', '9876543210@mobile.invalid']) expect(loginId.safeParse(bad).success, bad).toBe(false);
  });

  it('never mails an account that signs in with a mobile number', () => {
    expect(canReceiveEmail('9876543210@mobile.invalid')).toBe(false);
    expect(canReceiveEmail('ravi@shop.in')).toBe(true);
  });
});

describe('isOwnLoginAsPassword', () => {
  it('knows the own mobile number and email, however they are written', () => {
    for (const typed of ['9876543210', '+91 98765 43210', ' 09876543210 ']) expect(isOwnLoginAsPassword(typed, '9876543210@mobile.invalid'), typed).toBe(true);
    expect(isOwnLoginAsPassword('Ravi@Shop.in', 'ravi@shop.in')).toBe(true);
  });
  it('leaves every other password alone', () => {
    expect(isOwnLoginAsPassword('9876543211', '9876543210@mobile.invalid')).toBe(false);
    expect(isOwnLoginAsPassword('9876543210', 'ravi@shop.in')).toBe(false);
  });
});

describe('hasPortalLook', () => {
  const look = (...keys: string[]) => hasPortalLook((k) => keys.includes(k));
  it('is for people who send papers but do not keep the books', () => {
    expect(look('portal.create')).toBe(true);
    expect(look('portal.create', 'accounting.create')).toBe(false);
    expect(look('portal.view')).toBe(false);
  });
});
