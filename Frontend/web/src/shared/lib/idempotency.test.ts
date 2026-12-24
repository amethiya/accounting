import { describe, expect, it } from 'vitest';

import { attemptKeys } from './idempotency.js';

describe('keys for saving a new document', () => {
  it('stay the same while the same content is tried again, and change with the content or after a save', () => {
    const keys = attemptKeys();
    const first = keys.keyFor({ customer: 'a', lines: [1] });
    expect(keys.keyFor({ customer: 'a', lines: [1] })).toBe(first);
    const changed = keys.keyFor({ customer: 'a', lines: [2] });
    expect(changed).not.toBe(first);
    keys.saved();
    expect(keys.keyFor({ customer: 'a', lines: [2] })).not.toBe(changed);
  });
});
