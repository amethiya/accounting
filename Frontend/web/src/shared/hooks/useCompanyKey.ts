import { companyKeyFor } from '../api/masters.js';
import { useSessionStore } from '../model/session.store.js';

/**
 * The active-company segment every tenant-scoped query key carries. Read from
 * the session's tenant context, never typed in (HANDOFF §9.8).
 */
export function useCompanyKey(): string {
  return useSessionStore((state) => companyKeyFor(state.activeCompanyId));
}
