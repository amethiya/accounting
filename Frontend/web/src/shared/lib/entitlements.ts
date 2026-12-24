import { planFeatureDefinition } from '@books/shared';
import type { EntitlementsView } from '@books/shared';
import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';

import { billingKeys, getEntitlements } from '../api/billing.js';
import { useActingKey } from '../hooks/useActingContext.js';
import { useSessionStore } from '../model/session.store.js';

/** The acting context's plan (T-2202). Undefined while loading or when it could not be read. */
export function useEntitlementsView(): EntitlementsView | undefined {
  const actingKey = useActingKey();
  const ready = useSessionStore((state) => state.status === 'authenticated' && state.contextStatus === 'ready');
  return useQuery({
    queryKey: billingKeys.entitlements(actingKey),
    queryFn: ({ signal }) => getEntitlements(signal),
    enabled: ready && actingKey !== 'none',
    staleTime: 60_000,
  }).data;
}

/**
 * Whether a plan feature's screens can be opened. A feature outside the plan still opens when old records can be read
 * (sales, banking and so on); only features whose reading is the product itself (GST figures) are closed. Unknown means
 * open: the server is what refuses, and a failed read must not lock anyone out.
 */
export function canOpenFeature(view: EntitlementsView | undefined, key: string): boolean {
  if (!view?.lockedFeatures.includes(key)) return true;
  return planFeatureDefinition(key)?.blocksReading !== true;
}

export function useEntitlements(): (key: string) => boolean {
  const view = useEntitlementsView();
  return useCallback((key: string) => canOpenFeature(view, key), [view]);
}
