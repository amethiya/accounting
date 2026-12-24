import { describe, expect, it } from 'vitest';

import { contrastRatio } from './contrast.js';

/**
 * The WCAG maths itself, independent of any brand's values (T-0311 WP-F). Per-brand
 * contrast is proved by each portal's own `app/theme/brands.test.ts`, which globs
 * that portal's `brands/*.json` and runs them through `contrastViolations`.
 */
describe('contrastRatio', () => {
  it('is 21:1 for black on white', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 0);
  });

  it('is 1:1 for identical colours', () => {
    expect(contrastRatio('#2563EB', '#2563EB')).toBeCloseTo(1, 5);
  });

  it('is order-independent', () => {
    expect(contrastRatio('#111827', '#F5F7FA')).toBeCloseTo(contrastRatio('#F5F7FA', '#111827'), 10);
  });
});
