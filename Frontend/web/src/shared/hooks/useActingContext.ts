import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';

import { switchActingContext } from '../model/acting-context.js';
import { useSessionStore } from '../model/session.store.js';
import type { ActingContext, ContextStatus, ContextVia } from '../model/session.store.js';

/** `practice` while acting as a CA firm / partner / platform, `company` inside one company's books. */
export type ActingMode = 'company' | 'practice' | 'none';

export type ScopeTarget = Extract<ActingContext, { kind: 'scope' }>;

export const COMPANY_HOME = '/';
export const PRACTICE_HOME = '/practice/clients';

export interface UseActingContextResult {
  mode: ActingMode;
  /** The explicit context, or what the server resolved when the user has only one assignment. */
  context: ActingContext | null;
  via: ContextVia | null;
  status: ContextStatus;
  /**
   * Each switch is one action (T-0603 D3): audit, context, server permissions, home of the new mode. Rejects with the `ApiError`.
   * `landing` is the company page to arrive on (T-1915: a client's GST page); default the company home.
   */
  switchToCompany: (companyId: string, landing?: string) => Promise<void>;
  switchToScope: (scope: ScopeTarget) => Promise<void>;
}

export function modeOf(context: ActingContext | null): ActingMode {
  if (!context) return 'none';
  return context.kind === 'company' ? 'company' : 'practice';
}

export function useActingContext(): UseActingContextResult {
  const navigate = useNavigate();
  const { actingContext, resolvedContext, via, contextStatus } = useSessionStore(
    useShallow((state) => ({
      actingContext: state.actingContext,
      resolvedContext: state.resolvedContext,
      via: state.via,
      contextStatus: state.contextStatus,
    })),
  );
  const context = actingContext ?? resolvedContext;

  const switchTo = useCallback(
    async (target: ActingContext, home: string) => {
      // flushSync commits the new page before the new context is applied. Without it the old page can still be on
      // screen for a moment, and its mode guard sends the person to the dashboard instead of the page they asked for.
      await switchActingContext(target, () => void navigate(home, { flushSync: true }));
    },
    [navigate],
  );

  const switchToCompany = useCallback(
    (companyId: string, landing: string = COMPANY_HOME) => switchTo({ kind: 'company', companyId }, landing),
    [switchTo],
  );
  const switchToScope = useCallback((scope: ScopeTarget) => switchTo(scope, PRACTICE_HOME), [switchTo]);

  return { mode: modeOf(context), context, via, status: contextStatus, switchToCompany, switchToScope };
}

/** The current context's key, for query keys and cache clearing: never shared between two contexts. */
export function actingKeyOf(context: ActingContext | null): string {
  if (!context) return 'none';
  return context.kind === 'company' ? `company:${context.companyId}` : `scope:${context.scopeType}:${context.scopeId ?? ''}`;
}

export function useActingKey(): string {
  return useSessionStore((state) => actingKeyOf(state.actingContext ?? state.resolvedContext));
}
