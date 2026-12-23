import { describe, expect, it } from 'vitest';

import { WEBSITE_LEAD_CONSENT_VERSION, websiteLeadCreate } from './leads.js';

const base = { name: 'Asha', email: 'asha@example.test', audience: 'business', consent: true, consentVersion: WEBSITE_LEAD_CONSENT_VERSION };
const codes = (input: object) => websiteLeadCreate.safeParse(input).error?.issues.map((i) => [i.path[0], i.message]);

describe('websiteLeadCreate', () => {
  it('trims text, treats an empty optional field as not given, and defaults to English', () => {
    expect(websiteLeadCreate.parse({ ...base, name: ' Asha ', phone: '', organisation: ' ', message: '' })).toEqual({
      ...base,
      phone: undefined,
      organisation: undefined,
      message: undefined,
      locale: 'en',
    });
  });

  it.each(['9876543210', '+91 98765 43210', '022-2345-6789'])('accepts the phone number %s', (phone) => {
    expect(websiteLeadCreate.parse({ ...base, phone }).phone).toBe(phone);
  });

  it('reports each problem with its code', () => {
    expect(codes({ ...base, name: ' ', email: 'nope', phone: 'abc', consent: false })).toEqual([
      ['name', 'REQUIRED'],
      ['email', 'EMAIL_INVALID'],
      ['phone', 'PHONE_INVALID'],
      ['consent', 'REQUIRED'],
    ]);
  });

  it('refuses unknown fields', () => {
    expect(websiteLeadCreate.safeParse({ ...base, status: 'closed' }).success).toBe(false);
  });
});
