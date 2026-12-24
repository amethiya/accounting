import { PERMISSION_ACTIONS, PERMISSION_AREAS } from '@books/shared';
import { describe, expect, it } from 'vitest';

import { ACTIONS, MODULES } from '../../db/seeds/permission-matrix.js';

/** A module or action missing from the role editor's lists could be granted by a copied role and never be seen. */
describe('role editor lists', () => {
  it('cover every module and action of the permission matrix', () => {
    expect(PERMISSION_AREAS.flatMap((area) => [...area.modules]).sort()).toEqual([...MODULES].sort());
    expect([...PERMISSION_ACTIONS].sort()).toEqual([...ACTIONS].sort());
  });
});
