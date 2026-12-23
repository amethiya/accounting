import { beforeAll, describe, expect, it } from 'vitest';

import { translateFieldIssue } from './errors.js';
import { initI18n } from './init.js';
import { TEST_BRAND } from '../testing/testBrand.js';

beforeAll(async () => {
  await initI18n({ brand: TEST_BRAND });
});

describe('field messages', () => {
  it('show the real limits', () => {
    expect(translateFieldIssue({ code: 'TOO_LARGE', params: { max: 24 } }, undefined)).toContain('24');
    expect(translateFieldIssue({ code: 'TOO_SMALL', params: { min: 2 } }, undefined)).toContain('2');
  });

  it.each(['TOO_LARGE', 'TOO_SMALL', 'TOO_FEW', 'TOO_LONG'])('never show a raw placeholder when the limit of %s is missing', (code) => {
    const text = translateFieldIssue({ code }, undefined);
    expect(text).not.toBe('');
    expect(text).not.toContain('{{');
  });

  it('have words for a value that must be more than zero', () => {
    expect(translateFieldIssue({ code: 'NOT_POSITIVE' }, undefined)).toMatch(/more than 0/);
  });
});
