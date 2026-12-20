import type { FeatureEntry, FeatureHit } from '@books/shared/feature-registry';
import { useDeferredValue, useMemo } from 'react';

import type { LoadedRegistry } from './useFeatureRegistry.js';
import { resolveFeatureAccess } from '../lib/resolveFeatureAccess.js';
import type { FeatureAccess, FeatureAccessContext } from '../lib/resolveFeatureAccess.js';

export interface ResolvedHit {
  hit: FeatureHit;
  access: FeatureAccess;
}

export interface FeatureSearchResult {
  exact: boolean;
  total: number;
  hits: ResolvedHit[];
}

const EMPTY: FeatureSearchResult = { exact: false, total: 0, hits: [] };

/** One pure pass, no network and no debounce (T-4104 D4): the query is deferred so typing never janks. */
export function useFeatureSearch(
  registry: LoadedRegistry | undefined,
  query: string,
  language: 'en' | 'hi',
  ctx: FeatureAccessContext,
): { result: FeatureSearchResult; pending: boolean } {
  const deferred = useDeferredValue(query);
  const result = useMemo(() => {
    if (!registry || deferred.trim() === '') return EMPTY;
    const found = registry.search(registry.index, deferred, {
      language,
      isVisible: (entry: FeatureEntry) => entry.portal === 'admin' && resolveFeatureAccess(entry, ctx) !== 'hidden',
    });
    return {
      exact: found.exact,
      total: found.total,
      hits: found.hits.map((hit) => ({ hit, access: resolveFeatureAccess(hit.entry, ctx) })),
    };
  }, [registry, deferred, language, ctx]);
  return { result, pending: deferred !== query };
}
