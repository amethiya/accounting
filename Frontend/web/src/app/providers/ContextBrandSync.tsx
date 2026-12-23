import { useEffect } from 'react';

import { getCurrentBrand } from '../../shared/api/brand.js';
import { useActingKey } from '../../shared/hooks/useActingContext.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { followContextBrand } from '../theme/loadRuntimeBrand.js';

/** T-5601: on the platform's address, shows the brand of the firm or client being worked in, and drops it on sign-out. */
export function ContextBrandSync() {
  const actingKey = useActingKey();
  const epoch = useSessionStore((state) => state.sessionEpoch);
  const signedOut = useSessionStore((state) => state.status === 'anonymous');
  const ready = useSessionStore((state) => state.status === 'authenticated' && state.contextStatus === 'ready');

  useEffect(() => {
    if (signedOut) void followContextBrand(null);
    else if (ready) void followContextBrand(() => getCurrentBrand());
  }, [signedOut, ready, actingKey, epoch]);

  return null;
}
