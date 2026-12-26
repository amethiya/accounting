import type { NotificationLink } from '@books/shared';
import { describe, expect, it } from 'vitest';

import { notificationDestination } from './destination.js';

/** T-2601: every alert opens the right page in the right company or firm. */
describe('notificationDestination', () => {
  const company = { kind: 'company', companyId: 'c1' };
  const firm = { kind: 'scope', scopeType: 'ca_firm', scopeId: 'f1' };
  const cases: [NotificationLink, object, string][] = [
    [{ to: 'approval', companyId: 'c1', itemId: 'i1' }, company, '/approvals/i1'],
    [{ to: 'practiceReview', firmId: 'f1', companyId: 'c1', itemId: 'i1' }, firm, '/practice/review/c1/i1'],
    [{ to: 'document', companyId: 'c1', documentType: 'sales_invoice', documentId: 'd1' }, company, '/sales/invoices/d1'],
    [{ to: 'document', companyId: 'c1', documentType: 'no_page_yet', documentId: 'd1' }, company, '/submissions'],
    [{ to: 'request', companyId: 'c1', requestId: 'r1' }, company, '/requests/r1'],
    [{ to: 'practiceRequest', firmId: 'f1', companyId: 'c1', requestId: 'r1' }, firm, '/practice/requests/c1/r1'],
    [{ to: 'followUps', companyId: 'c1' }, company, '/outstanding/follow-ups'],
    [{ to: 'payables', companyId: 'c1' }, company, '/outstanding/payables'],
    [{ to: 'receivables', companyId: 'c1' }, company, '/outstanding/receivables'],
    [{ to: 'gst', companyId: 'c1' }, company, '/gst'],
    [{ to: 'papers', companyId: 'c1' }, company, '/papers'],
    [{ to: 'practicePapers', firmId: 'f1', companyId: 'c1' }, firm, '/practice/papers?customer=c1'],
    [{ to: 'smallSuppliers', companyId: 'c1' }, company, '/purchase/small-suppliers'],
    [{ to: 'cheques', companyId: 'c1' }, company, '/banking/cheques'],
    [{ to: 'memo', companyId: 'c1', memoId: 'm1' }, company, '/accounting/memos/m1'],
    [{ to: 'notice', companyId: 'c1', noticeId: 'n1' }, company, '/notices/n1'],
    [{ to: 'cashPlan', companyId: 'c1' }, company, '/banking/cash-plan'],
    [{ to: 'practiceClients', firmId: 'f1' }, firm, '/practice/clients'],
  ];
  it.each(cases)('%j', (link, context, path) => {
    expect(notificationDestination(link)).toEqual({ context, path });
  });
});
