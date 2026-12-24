/**
 * T-1201 D14 (Q-INV-08 A): who may see cost and value fields. A field-level rule
 * built on the existing permission vocabulary, not a new permission key.
 *
 * Pass the caller's effective permission set, resolved against the ADMITTING
 * assignment (T-0601 D4) by the controller. Fail-closed: an empty or unknown
 * set sees nothing. Lives in `common/` because masters applies the same rule to
 * item rates (T-1209) and inventory to stock cost and value (T-1203/T-1204).
 */
export type PermissionSet = ReadonlySet<string> | readonly string[];

function has(permissions: PermissionSet, key: string): boolean {
  return Array.isArray(permissions) ? permissions.includes(key) : (permissions as ReadonlySet<string>).has(key);
}

/** Purchase rate, opening stock rate, unit cost, stock value. */
export function canSeeCost(permissions: PermissionSet): boolean {
  return has(permissions, 'accounting.view');
}

/** Sale rate. */
export function canSeeSaleRate(permissions: PermissionSet): boolean {
  return has(permissions, 'accounting.view') || has(permissions, 'sales.view');
}
