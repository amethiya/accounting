import { describe, expect, it } from 'vitest';

import { createCustomRoleBody, PERMISSION_AREAS } from './index.js';

describe('custom role contract', () => {
  it('puts each module in one group only', () => {
    const modules = PERMISSION_AREAS.flatMap((area) => [...area.modules]);
    expect(new Set(modules).size).toBe(modules.length);
  });

  it('needs a name and at least one permission, and refuses unknown fields', () => {
    const ok = { name: ' Cashier ', permissionKeys: ['banking.view'] };
    expect(createCustomRoleBody.parse(ok)).toEqual({ name: 'Cashier', description: '', permissionKeys: ['banking.view'], basedOnRoleId: null });
    for (const bad of [{ ...ok, name: '  ' }, { ...ok, permissionKeys: [] }, { ...ok, permissionKeys: ['banking'] }, { ...ok, isSystem: true }]) {
      expect(createCustomRoleBody.safeParse(bad).success).toBe(false);
    }
  });
});
