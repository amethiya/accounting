import { ERROR_REASONS } from '@books/shared';

import { shownStatus } from '../src/features/documents/kinds';
import { ApiError } from '../src/shared/api/client';
import { blockingText, enumText, errorText, initI18n, setLanguage, snapshotLabel, warningText } from '../src/shared/i18n';
import termsEn from '../src/shared/i18n/locales/terms.en.json';
import { cellText, SNAPSHOT_ENUMS } from '../src/shared/lib/snapshot';

beforeAll(() => initI18n('en'));

it('has a name for every list a document under review uses', () => {
  const lists = new Set(Object.values(SNAPSHOT_ENUMS).flatMap((fields) => Object.values(fields)));
  expect([...lists].filter((name) => !(name in termsEn.enums))).toEqual([]);
});

it('has words for every reason the server can give', () => {
  expect(ERROR_REASONS.filter((r) => !(r in termsEn.errors.reason) && !(`${r}_other` in termsEn.errors.reason))).toEqual([]);
});

it('formats money as text, exactly, in Indian groups', () => {
  expect(cellText('money', 'amount', { value: '99999999999999.99' }, 'expense')).toBe('₹9,99,99,99,99,99,999.99');
  expect(cellText('enum', 'paymentMode', { value: 'paid' }, 'expense')).toBe('Paid now');
  expect(cellText('text', 'gstRate', { value: null }, 'expense')).toBe('No GST');
});

it('explains server problems in words, in both languages', async () => {
  expect(errorText(new ApiError(0, 'INTERNAL'))).not.toBe('');
  expect(errorText(new ApiError(401, 'UNAUTHENTICATED', 'AUTH_INVALID_CREDENTIALS'))).toMatch(/password/i);
  expect(warningText('BANKING_ON_ACCOUNT', { amount: '1250.00' })).toContain('₹1,250.00');
  // The list sends codes without their values: never show a raw {{placeholder}}.
  expect(warningText('SALES_CREDIT_LIMIT_EXCEEDED')).toBe('Credit limit exceeded');
  expect(blockingText('SOMETHING_NEW')).not.toContain('SOMETHING_NEW');
  expect(snapshotLabel('review.sales_invoice.field.date')).not.toContain('.');
  await setLanguage('hi');
  expect(enumText('reviewState', 'approved')).toMatch(/[\u0900-\u097F]/);
  await setLanguage('en');
});

it('says where a draft is', () => {
  const review = (state: 'submitted' | 'returned') => ({ itemId: 'x', state, version: 1 });
  expect(shownStatus({ status: 'draft', review: review('submitted') })).toBe('pending_review');
  expect(shownStatus({ status: 'draft', review: review('returned') })).toBe('returned');
  expect(shownStatus({ status: 'posted', review: null })).toBe('posted');
});
