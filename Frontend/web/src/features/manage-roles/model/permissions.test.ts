import { describe, expect, it } from 'vitest';

import { groupKeys, toggleKey, toggleModule } from './permissions.js';

const available = new Set(['sales.view', 'sales.create', 'sales.approve', 'exports.create']);

describe('role permissions', () => {
  it('groups keys by area in a fixed order and leaves empty rows out', () => {
    expect(groupKeys(['gst.view', 'sales.approve', 'sales.view', 'unknown.view'])).toEqual([
      { area: 'trade', modules: [{ module: 'sales', actions: ['view', 'approve'] }] },
      { area: 'tax', modules: [{ module: 'gst', actions: ['view'] }] },
    ]);
  });

  it('ticks See with any action, and clears the row with See', () => {
    const one = toggleKey(new Set(), 'sales', 'create', true, available);
    expect([...one].sort()).toEqual(['sales.create', 'sales.view']);
    expect([...toggleKey(one, 'sales', 'create', false, available)]).toEqual(['sales.view']);
    expect([...toggleKey(new Set([...one, 'gst.view']), 'sales', 'view', false, available)]).toEqual(['gst.view']);
  });

  it('does not tick a See the person may not give', () => {
    expect([...toggleKey(new Set(), 'exports', 'create', true, available)]).toEqual(['exports.create']);
  });

  it('ticks and clears a whole row', () => {
    const row = groupKeys([...available])[0]!.modules[0]!;
    const all = toggleModule(new Set(['gst.view']), row, true);
    expect(all.size).toBe(4);
    expect([...toggleModule(all, row, false)]).toEqual(['gst.view']);
  });
});
