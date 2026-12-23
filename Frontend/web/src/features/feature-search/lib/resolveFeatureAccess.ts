import { planFeatureForPath } from '@books/shared';
import type { FeatureEntry } from '@books/shared/feature-registry';

export type FeatureAccess = 'open' | 'turnedOff' | 'locked' | 'planned' | 'hidden';

export interface FeatureAccessContext {
  /** The acting mode of the session. `none` (unknown / syncing) hides everything. */
  mode: 'company' | 'practice' | 'none';
  /** Fail-closed permission check against the session's effective permissions. */
  has: (key: string) => boolean;
  /** True when the user was admitted as the client itself (or platform) rather than through a firm. */
  viaClientSide: boolean;
  /** `true` on, `false` off, `undefined` while loading or unknown. */
  featureEnabled: (key: string) => boolean | undefined;
  canEditFeatures: boolean;
  entitled: (key: string) => boolean;
}

/**
 * The one place that decides what search reveals (T-4104 D3, Q-SRCH-01 A):
 * features the user cannot open are hidden; a feature switched off shows as "turned off" only to
 * someone who can switch it on; unbuilt features show as planned; unentitled ones as locked.
 * Same fail-closed rules as the sidebar: unknown means hidden.
 */
export function resolveFeatureAccess(entry: FeatureEntry, ctx: FeatureAccessContext): FeatureAccess {
  if (ctx.mode === 'none') return 'hidden';
  if (entry.mode !== 'any' && entry.mode !== ctx.mode) return 'hidden';
  if (!entry.allOf.every((key) => ctx.has(key))) return 'hidden';
  if (entry.anyOf && !entry.anyOf.some((key) => ctx.has(key))) return 'hidden';
  if (entry.clientSideOnly && !ctx.viaClientSide) return 'hidden';
  if (entry.status === 'planned') return 'planned';
  if (entry.featureGate) {
    const enabled = ctx.featureEnabled(entry.featureGate);
    if (enabled === undefined) return 'hidden';
    if (!enabled) return ctx.canEditFeatures ? 'turnedOff' : 'hidden';
  }
  const planFeature = entry.entitlementKey ?? (entry.route ? planFeatureForPath(entry.route) : null);
  if (planFeature && !ctx.entitled(planFeature)) return 'locked';
  return 'open';
}
