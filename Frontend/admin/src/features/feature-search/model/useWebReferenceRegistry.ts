import type { FeatureCategory, FeatureEntry, FeatureIndex, searchFeatures } from '@books/shared/feature-registry';
import { useEffect, useState } from 'react';

import type { LoadedRegistry } from './useFeatureRegistry.js';
import { loadFeatureRegistry } from './useFeatureRegistry.js';

/** Both registries, for the read-only "All features" reference (T-4108). No access filtering: support sees everything. */
export interface ReferenceRegistry {
  admin: LoadedRegistry;
  web: {
    entries: readonly FeatureEntry[];
    byId: ReadonlyMap<string, FeatureEntry>;
    index: FeatureIndex;
    categories: readonly FeatureCategory[];
    search: typeof searchFeatures;
  };
}

let cached: Promise<ReferenceRegistry> | undefined;

function loadReferenceRegistry(): Promise<ReferenceRegistry> {
  cached ??= Promise.all([loadFeatureRegistry(), import('@books/shared/feature-registry')])
    .then(([admin, module]) => ({
      admin,
      web: {
        entries: module.WEB_FEATURES,
        byId: new Map(module.WEB_FEATURES.map((entry) => [entry.id, entry])),
        index: module.buildFeatureIndex(module.WEB_FEATURES),
        categories: module.FEATURE_CATEGORIES.filter((c) => c.portal === 'web'),
        search: module.searchFeatures,
      },
    }))
    .catch((error: unknown) => {
      cached = undefined;
      throw error;
    });
  return cached;
}

export type ReferenceRegistryState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; registry: ReferenceRegistry };

export function useReferenceRegistry(): ReferenceRegistryState {
  const [state, setState] = useState<ReferenceRegistryState>({ status: 'loading' });
  useEffect(() => {
    let active = true;
    loadReferenceRegistry().then(
      (registry) => active && setState({ status: 'ready', registry }),
      () => active && setState({ status: 'error' }),
    );
    return () => {
      active = false;
    };
  }, []);
  return state;
}
