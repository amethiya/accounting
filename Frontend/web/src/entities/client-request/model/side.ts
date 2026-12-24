import type { ClientRequestSide } from '@books/shared';

import { useSessionStore } from '../../../shared/model/session.store.js';

/**
 * Which side of the conversation the signed-in person is on, from how the server admitted them (`via.scopeType`):
 * a firm admission is the practice side, anything else (the company itself) is the client side. Wording only; the
 * server decides what each side may do. Unknown (no `via` yet) reads as the client side, the one that shows less.
 */
export function useRequestSide(): ClientRequestSide {
  // Acting as the firm itself (T-1813: the cross-client screens) is the practice side too, with no `via` at all.
  return useSessionStore((state) => {
    const context = state.actingContext ?? state.resolvedContext;
    const asFirm = context?.kind === 'scope' && context.scopeType === 'ca_firm';
    return asFirm || state.via?.scopeType === 'ca_firm' ? 'practice' : 'client';
  });
}

export const otherSide = (side: ClientRequestSide): ClientRequestSide => (side === 'client' ? 'practice' : 'client');

/**
 * The firm the practice session is acting as, from the tenant context (never typed in); null in company mode.
 * Practice request reads are disabled without it.
 */
export function usePracticeFirmId(): string | null {
  return useSessionStore((state) => {
    const context = state.actingContext ?? state.resolvedContext;
    return context?.kind === 'scope' && context.scopeType === 'ca_firm' ? context.scopeId : null;
  });
}
