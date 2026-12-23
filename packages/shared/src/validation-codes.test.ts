import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { settleAmountString } from './documents/settle-split.js';
import { assetBody } from './fixed-assets/index.js';
import { optionalPhone } from './module-common/index.js';
import { toFieldIssue, VALIDATION_CODES } from './validation-codes.js';

const issuesOf = (schema: z.ZodTypeAny, value: unknown) => {
  const result = schema.safeParse(value);
  return result.success ? [] : result.error.issues.map(toFieldIssue);
};

describe('number messages', () => {
  it('say "more than 0" when no lower limit came with the problem', () => {
    const schema = z.string().refine((v) => Number(v) > 0, VALIDATION_CODES.TOO_SMALL);
    expect(issuesOf(schema, '0')).toEqual([{ code: 'NOT_POSITIVE' }]);
  });

  it('carry the real lower and upper limits', () => {
    const schema = z.number().min(2, VALIDATION_CODES.TOO_SMALL).max(9, VALIDATION_CODES.TOO_LARGE);
    expect(issuesOf(schema, 1)).toMatchObject([{ code: 'TOO_SMALL', params: { min: 2 } }]);
    expect(issuesOf(schema, 10)).toMatchObject([{ code: 'TOO_LARGE', params: { max: 9 } }]);
  });
});

describe('checks that compare amounts', () => {
  it.each(['abc', '', '0', '-5'])('refuse a settlement of %j instead of throwing', (value) => {
    expect(settleAmountString.safeParse(value).success).toBe(false);
  });

  it.each(['cost', 'residualValue', 'openingAccumulated'].flatMap((field) => ['Test', '', ' '].map((bad) => [field, bad])))('refuse an asset whose %s is %j instead of throwing', (field, bad) => {
    const asset = { name: 'Van', cost: '1000.00', residualValue: '0.00', openingAccumulated: '0.00', purchaseDate: '2026-04-01', putToUseDate: '2026-04-01', [field!]: bad };
    const result = assetBody.safeParse(asset);
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path[0])).toContain(field);
  });
});

describe('phone numbers', () => {
  it.each([null, '', '9876543210', '+91 98765 43210', '022-2412 3456', '(022) 24123456'])('take %j', (value) => {
    expect(optionalPhone.safeParse(value).success).toBe(true);
  });
  it.each(['12ab', '12', 'call me', '+'])('refuse %j', (value) => {
    expect(issuesOf(optionalPhone, value)).toEqual([{ code: 'PHONE_INVALID' }]);
  });
});
