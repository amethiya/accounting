import { z } from 'zod';

import { apiFetch } from './client.js';

/**
 * Vite sets `import.meta.env.DEV` for both `vite dev` and `vitest` — matches
 * `shared/api/masters.ts`'s "parsed in dev and test builds, skipped in the
 * production build" convention.
 */
const CONTRACT_CHECK_ENABLED = import.meta.env.DEV;

/** The slice of a company the Statement screens read: its own state, to prefill "State (place of supply)" for a new Masters party. */
export interface CompanyStateInfo {
  id: string;
  stateCode: string | null;
}

/** `GET /api/v1/companies/:id` (requires `company.view`). Only `id` and `stateCode` are asserted; everything else is left alone. */
export async function getCompanyState(id: string): Promise<CompanyStateInfo> {
  const raw = await apiFetch<unknown>(`/companies/${id}`);
  if (CONTRACT_CHECK_ENABLED) {
    const result = z.object({ id: z.string(), stateCode: z.string().nullable() }).safeParse(raw);
    if (!result.success) {
      throw new Error(
        `shared/api/companies.ts: GET /companies/:id response did not match the expected shape — ${result.error.message}`,
      );
    }
  }
  const company = raw as { id: string; stateCode: string | null };
  return { id: company.id, stateCode: company.stateCode };
}
