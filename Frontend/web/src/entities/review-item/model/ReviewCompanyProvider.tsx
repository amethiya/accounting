import type { ReactNode } from 'react';

import { ReviewCompanyContext } from './reviewCompanyContext.js';

/**
 * Pins the review reads and writes below it to one company, for the practice review screen
 * (T-1102 D2): the accountant works across clients while the acting context stays the firm. Every
 * call under it sends `X-Company-Id` for that client (never `X-Scope`), and every query key
 * carries that client's id, so nothing is cached under the firm's keys. The id comes from the
 * queue row that was opened; the server's admission decides whether it is honoured.
 */
export function ReviewCompanyProvider({ companyId, children }: { companyId: string; children: ReactNode }) {
  return <ReviewCompanyContext.Provider value={companyId}>{children}</ReviewCompanyContext.Provider>;
}
