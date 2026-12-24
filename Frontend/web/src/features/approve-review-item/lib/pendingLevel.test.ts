import { describe, expect, it } from 'vitest';

import { pendingLevel } from './pendingLevel.js';

const approval = (done: number, total: number) => ({
  ruleName: 'R', done, total,
  steps: Array.from({ length: total }, (_, i) => ({ level: i + 1, roleName: `Role ${i + 1}`, approvedAt: i < done ? '2026-12-10T00:00:00.000Z' : null })),
});

describe('pendingLevel', () => {
  it('is null when approving posts: no rule, one level, or the last level', () => {
    expect(pendingLevel(null)).toBeNull();
    expect(pendingLevel(approval(0, 1))).toBeNull();
    expect(pendingLevel(approval(1, 2))).toBeNull();
  });
  it('names the level being given and who is next', () => {
    expect(pendingLevel(approval(0, 3))).toEqual({ level: 1, total: 3, next: 'Role 2' });
  });
});
