import { companySupportAccessList, supportAccess } from '@books/shared';
import type { CompanySupportAccessList, SupportAccess } from '@books/shared';

import { apiFetch } from './client.js';

/** Platform support asking to read this company's books (M46): the company's side. */
export async function listCompanySupportAccess(companyId: string, show: 'open' | 'all', signal?: AbortSignal): Promise<CompanySupportAccessList> {
  return companySupportAccessList.parse(
    await apiFetch<unknown>(`/companies/${companyId}/support-access?show=${show}&pageSize=10`, { acting: { kind: 'company', companyId }, signal }),
  );
}

export async function answerSupportAccess(companyId: string, accessId: string, action: 'approve' | 'decline' | 'end'): Promise<SupportAccess> {
  return supportAccess.parse(
    await apiFetch<unknown>(`/companies/${companyId}/support-access/${accessId}/${action}`, { method: 'POST', acting: { kind: 'company', companyId } }),
  );
}
