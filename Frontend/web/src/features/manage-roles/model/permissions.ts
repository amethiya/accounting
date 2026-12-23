import { PERMISSION_ACTIONS, PERMISSION_AREAS } from '@books/shared';
import type { PermissionActionKey, PermissionAreaKey, PermissionModuleKey } from '@books/shared';

export interface ModuleRow {
  module: PermissionModuleKey;
  actions: PermissionActionKey[];
}
export interface AreaRows {
  area: PermissionAreaKey;
  modules: ModuleRow[];
}

const keyOf = (module: string, action: string): string => `${module}.${action}`;

/** The given keys as groups of modules, in the editor's order. Modules and groups with nothing in them are left out. */
export function groupKeys(keys: readonly string[]): AreaRows[] {
  const has = new Set(keys);
  return PERMISSION_AREAS.map(({ key, modules }) => ({
    area: key,
    modules: modules
      .map((module) => ({ module, actions: PERMISSION_ACTIONS.filter((action) => has.has(keyOf(module, action))) }))
      .filter((row) => row.actions.length > 0),
  })).filter((group) => group.modules.length > 0);
}

/**
 * Ticks or clears one box. Every action needs its page, so ticking one also ticks See, and clearing See clears the rest
 * of that row. `available` limits what is ticked along to what the person may give.
 */
export function toggleKey(selected: ReadonlySet<string>, module: string, action: PermissionActionKey, on: boolean, available: ReadonlySet<string>): Set<string> {
  const next = new Set(selected);
  if (on) {
    next.add(keyOf(module, action));
    if (available.has(keyOf(module, 'view'))) next.add(keyOf(module, 'view'));
  } else if (action === 'view') {
    PERMISSION_ACTIONS.forEach((a) => next.delete(keyOf(module, a)));
  } else {
    next.delete(keyOf(module, action));
  }
  return next;
}

/** Ticks or clears a whole row. */
export function toggleModule(selected: ReadonlySet<string>, row: ModuleRow, on: boolean): Set<string> {
  const next = new Set(selected);
  row.actions.forEach((action) => (on ? next.add(keyOf(row.module, action)) : next.delete(keyOf(row.module, action))));
  return next;
}
