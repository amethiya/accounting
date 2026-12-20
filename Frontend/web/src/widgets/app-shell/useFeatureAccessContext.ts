import { useMemo } from 'react';

import { useCompanyFeatureMap } from './navGates.js';
import { EDIT_COMPANY_FEATURES_PERMISSION } from '../../features/edit-company-features/index.js';
import type { FeatureAccessContext } from '../../features/feature-search/index.js';
import { modeOf } from '../../shared/hooks/useActingContext.js';
import { useEntitlements } from '../../shared/lib/entitlements.js';
import { useSessionStore } from '../../shared/model/session.store.js';

/**
 * Builds the context `resolveFeatureAccess` reads, from the same session, permission and
 * acting-context state the sidebar uses (T-4104 D3). An unauthenticated or still-syncing session is
 * mode `none`, which hides every result: fail closed.
 */
export function useFeatureAccessContext(): FeatureAccessContext {
  const status = useSessionStore((state) => state.status);
  const contextStatus = useSessionStore((state) => state.contextStatus);
  const context = useSessionStore((state) => state.actingContext ?? state.resolvedContext);
  const permissions = useSessionStore((state) => state.permissions);
  const via = useSessionStore((state) => state.via);
  const featureEnabled = useCompanyFeatureMap();
  const entitled = useEntitlements();

  const authenticated = status === 'authenticated' && contextStatus === 'ready';
  const mode = authenticated ? modeOf(context) : 'none';
  const viaClientSide = via?.scopeType === 'company' || via?.scopeType === 'platform';

  return useMemo(
    () => ({
      mode,
      has: (key: string) => authenticated && permissions.includes(key),
      viaClientSide,
      featureEnabled,
      canEditFeatures: authenticated && permissions.includes(EDIT_COMPANY_FEATURES_PERMISSION),
      entitled,
    }),
    [mode, authenticated, permissions, viaClientSide, featureEnabled, entitled],
  );
}
