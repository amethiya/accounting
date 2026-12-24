import { describe, expect, it } from 'vitest';

import { hostnameOf, partnerHostname } from './domains.js';

describe('partner web address', () => {
  it('accepts what people paste', () => {
    for (const typed of ['books.sharma.in', ' https://Books.Sharma.in/ ', 'http://books.sharma.in:443/login?x=1', 'books.sharma.in.']) {
      expect(partnerHostname.parse(typed)).toBe('books.sharma.in');
    }
    expect(partnerHostname.parse('accounts.sharma-ca.co.in')).toBe('accounts.sharma-ca.co.in');
    expect(partnerHostname.parse('books.xn--11b4c3d.xn--h2brj9c')).toBe('books.xn--11b4c3d.xn--h2brj9c');
  });

  it('refuses anything that is not a domain name', () => {
    for (const typed of ['', 'sharma', '192.168.1.5', '[::1]', 'books_sharma.in', '-a.in', 'a..in', 'books sharma.in', 'me@sharma.in', `${'a'.repeat(64)}.in`]) {
      expect(partnerHostname.safeParse(typed).success, typed).toBe(false);
    }
  });

  it('keeps only the host', () => {
    expect(hostnameOf('HTTPS://A.b/c#d')).toBe('a.b');
  });
});
