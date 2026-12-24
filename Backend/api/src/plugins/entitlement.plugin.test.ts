import { describe, expect, it } from 'vitest';

import { STOPS_WHEN_READ_ONLY } from './entitlement.plugin.js';
import { MODULES } from '../db/seeds/permission-matrix.js';

/** These keep working on a stopped plan. A new module must be added here or to `STOPS_WHEN_READ_ONLY`, on purpose. */
const KEEPS_WORKING = ['company', 'users', 'roles', 'reports', 'tasks', 'exports', 'plans', 'audit', 'settings', 'portal'];

describe('a stopped plan', () => {
  it('has a decision for every permission module', () => {
    expect([...STOPS_WHEN_READ_ONLY, ...KEEPS_WORKING].sort()).toEqual([...MODULES].sort());
  });
});
