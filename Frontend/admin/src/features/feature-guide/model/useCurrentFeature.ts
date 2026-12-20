import { useMemo } from 'react';

import type { CurrentFeature, GuideRegistry, ResolveGuideAccess } from './types.js';

/**
 * The registry entry for the page on screen, with its access state (T-4105 D3). Hidden entries yield
 * nothing, so a page the user cannot see has no guide trigger.
 */
export function useCurrentFeature(
  registry: GuideRegistry | undefined,
  pathname: string,
  resolve: ResolveGuideAccess,
): CurrentFeature | undefined {
  return useMemo(() => {
    const entry = registry?.findForPath(pathname);
    if (!entry) return undefined;
    const access = resolve(entry);
    return access === 'hidden' ? undefined : { entry, access };
  }, [registry, pathname, resolve]);
}
