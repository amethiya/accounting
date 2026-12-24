import { useQuery } from '@tanstack/react-query';

import { getAiStatus } from '../../../shared/api/ai.js';
import { useSessionStore } from '../../../shared/model/session.store.js';

const STALE_MS = 60_000;

/** One entry per company or firm on screen, because each customer agrees for itself. */
export function useAiStatusKey() {
  const place = useSessionStore((s) => {
    const context = s.actingContext ?? s.resolvedContext;
    return context === null ? '' : context.kind === 'company' ? context.companyId : `${context.scopeType}:${context.scopeId ?? ''}`;
  });
  return ['ai', 'status', place] as const;
}

/**
 * Whether AI help shows here at all: the admin switched it on and the plan has it. While that is not known, or cannot be
 * found out, nothing about AI is shown.
 */
export function useAiStatus() {
  const { data } = useQuery({ queryKey: useAiStatusKey(), queryFn: ({ signal }) => getAiStatus(signal), staleTime: STALE_MS, retry: false });
  const shown = data !== undefined && data.on && data.inPlan;
  return { shown, company: data?.company ?? null, ready: shown && (data.company === null || data.company.agreed) };
}
