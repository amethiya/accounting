/**
 * Plan entitlements (T-4104 D3). Every feature is entitled until the plans module lands.
 * M26 replaces this one hook with the real subscription check.
 */
const ALWAYS_ENTITLED = (): boolean => true;

export function useEntitlements(): (key: string) => boolean {
  return ALWAYS_ENTITLED;
}
