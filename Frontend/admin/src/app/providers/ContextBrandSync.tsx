import { useEffect } from 'react';

import { getCurrentBrand } from '../../shared/api/brand.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { followContextBrand } from '../theme/loadRuntimeBrand.js';

/** T-5601: a partner's own people see their brand here (Q-WL-04), from sign-in to sign-out. Platform staff see the platform's. */
export function ContextBrandSync() {
  const status = useSessionStore((state) => state.status);
  const partnerId = useSessionStore((state) => (state.defaultScope?.scopeType === 'partner' ? state.defaultScope.scopeId : null));

  useEffect(() => {
    if (status === 'bootstrapping') return;
    void followContextBrand(status === 'authenticated' && partnerId ? () => getCurrentBrand() : null);
  }, [status, partnerId]);

  return null;
}
