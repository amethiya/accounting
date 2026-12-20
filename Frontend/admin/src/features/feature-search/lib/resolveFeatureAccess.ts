import type { FeatureEntry } from '@books/shared/feature-registry';

export type FeatureAccess = 'open' | 'planned' | 'hidden';

export interface FeatureAccessContext {
  /** True only for a signed-in session; anything else hides every entry (fail closed). */
  authenticated: boolean;
  /** Fail-closed permission check against the session's effective permissions. */
  has: (key: string) => boolean;
}

/**
 * The one place that decides what admin search reveals (T-4107 D2). The portal is platform-only
 * today, so entries with `allOf: []` are open; unbuilt ones are planned (they still open their
 * placeholder page); an entry that needs a permission the session does not hold is hidden.
 * Same fail-closed shape as the web portal, ready for partner admins (M44/M48).
 */
export function resolveFeatureAccess(entry: FeatureEntry, ctx: FeatureAccessContext): FeatureAccess {
  if (!ctx.authenticated) return 'hidden';
  if (!entry.allOf.every((key) => ctx.has(key))) return 'hidden';
  if (entry.anyOf && !entry.anyOf.some((key) => ctx.has(key))) return 'hidden';
  if (entry.status === 'planned') return 'planned';
  return 'open';
}
