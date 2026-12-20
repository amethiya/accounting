import type { FeatureCategory, FeatureEntry, FeatureIndex, FeatureLanguage, searchFeatures } from '@books/shared/feature-registry';
import { useEffect, useRef, useState } from 'react';

export interface LoadedRegistry {
  index: FeatureIndex;
  byId: ReadonlyMap<string, FeatureEntry>;
  categories: readonly FeatureCategory[];
  languages: readonly FeatureLanguage[];
  search: typeof searchFeatures;
  /** Entry for the page on screen (exact route, else longest prefix), web portal only. */
  findForPath: (pathname: string) => FeatureEntry | undefined;
}

let cached: Promise<LoadedRegistry> | undefined;

/** Loads the registry chunk once (T-4104 D2); a failure is forgotten so the next open retries. */
export function loadFeatureRegistry(): Promise<LoadedRegistry> {
  cached ??= import('@books/shared/feature-registry')
    .then((module) => ({
      index: module.buildFeatureIndex(module.WEB_FEATURES),
      byId: new Map(module.WEB_FEATURES.map((entry) => [entry.id, entry])),
      categories: module.FEATURE_CATEGORIES.filter((c) => c.portal === 'web'),
      languages: module.FEATURE_LANGUAGES,
      search: module.searchFeatures,
      findForPath: (pathname: string) => module.findFeatureForPath(module.WEB_FEATURES, 'web', pathname),
    }))
    .catch((error: unknown) => {
      cached = undefined;
      throw error;
    });
  return cached;
}

/** Warms the registry chunk when the browser is idle, so the first open is instant. */
export function preloadFeatureRegistry(): () => void {
  const run = () => void loadFeatureRegistry().catch(() => undefined);
  if (typeof window.requestIdleCallback === 'function') {
    const handle = window.requestIdleCallback(run);
    return () => window.cancelIdleCallback(handle);
  }
  const handle = window.setTimeout(run, 1500);
  return () => window.clearTimeout(handle);
}

export type RegistryState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; registry: LoadedRegistry };

/** Loads on demand (immediately when `enabled`), e.g. the first time the palette opens. */
export function useFeatureRegistry(enabled: boolean): RegistryState {
  const [state, setState] = useState<RegistryState>({ status: 'loading' });
  const ready = useRef(false);
  useEffect(() => {
    if (!enabled || ready.current) return;
    let active = true;
    setState({ status: 'loading' });
    loadFeatureRegistry().then(
      (registry) => {
        if (!active) return;
        ready.current = true;
        setState({ status: 'ready', registry });
      },
      () => active && setState({ status: 'error' }),
    );
    return () => {
      active = false;
    };
  }, [enabled]);
  return state;
}
