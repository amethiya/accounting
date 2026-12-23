import type { PortalStatusBody } from '@books/shared';
import { useMutation } from '@tanstack/react-query';

import { useInvalidatePapers } from '../../entities/customer-paper/index.js';
import type { PaperItem } from '../../entities/customer-paper/index.js';
import { markPapers } from '../../shared/api/customerPortal.js';

type Mark = { status: 'new' } | { status: 'done' } | { status: 'resend'; reason: string };

/** Marks papers, one request per customer: a change always goes to the customer's own address, never the firm's. */
export function useMarkPapers() {
  const invalidate = useInvalidatePapers();
  return useMutation({
    mutationFn: async ({ papers, mark }: { papers: readonly PaperItem[]; mark: Mark }) => {
      const byCompany = new Map<string, string[]>();
      for (const paper of papers) byCompany.set(paper.company.id, [...(byCompany.get(paper.company.id) ?? []), paper.id]);
      let updated = 0;
      for (const [companyId, ids] of byCompany) updated += (await markPapers(companyId, { ...mark, ids } as PortalStatusBody)).updated;
      return updated;
    },
    onSettled: () => void invalidate(),
  });
}
