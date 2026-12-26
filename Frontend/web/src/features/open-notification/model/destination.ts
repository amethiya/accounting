import type { NotificationLink } from '@books/shared';

import { practiceRequestRoute, requestRoute } from '../../../entities/client-request/index.js';
import { reviewDocumentRoute } from '../../../entities/review-item/index.js';
import type { ActingContext } from '../../../shared/model/session.store.js';

export interface NotificationDestination {
  /** The company or firm the page belongs to; the app switches to it first when the user is somewhere else. */
  context: ActingContext;
  path: string;
}

const inCompany = (companyId: string, path: string): NotificationDestination => ({ context: { kind: 'company', companyId }, path });
const inFirm = (firmId: string, path: string): NotificationDestination => ({ context: { kind: 'scope', scopeType: 'ca_firm', scopeId: firmId }, path });

/** Where an alert opens. The server sends what it is about; the portal owns the routes. */
export function notificationDestination(link: NotificationLink): NotificationDestination {
  switch (link.to) {
    case 'approval':
      return inCompany(link.companyId, `/approvals/${link.itemId}`);
    case 'practiceReview':
      return inFirm(link.firmId, `/practice/review/${link.companyId}/${link.itemId}`);
    case 'document':
      return inCompany(link.companyId, reviewDocumentRoute(link.documentType, link.documentId) ?? '/submissions');
    case 'request':
      return inCompany(link.companyId, requestRoute(link.requestId));
    case 'practiceRequest':
      return inFirm(link.firmId, practiceRequestRoute(link.companyId, link.requestId));
    case 'followUps':
      return inCompany(link.companyId, '/outstanding/follow-ups');
    case 'payables':
      return inCompany(link.companyId, '/outstanding/payables');
    case 'receivables':
      return inCompany(link.companyId, '/outstanding/receivables');
    case 'gst':
      return inCompany(link.companyId, '/gst');
    case 'papers':
      return inCompany(link.companyId, '/papers');
    case 'practicePapers':
      return inFirm(link.firmId, `/practice/papers?customer=${link.companyId}`);
    case 'smallSuppliers':
      return inCompany(link.companyId, '/purchase/small-suppliers');
    case 'notice':
      return inCompany(link.companyId, `/notices/${link.noticeId}`);
    case 'cashPlan':
      return inCompany(link.companyId, '/banking/cash-plan');
    case 'cheques':
      return inCompany(link.companyId, '/banking/cheques');
    case 'memo':
      return inCompany(link.companyId, `/accounting/memos/${link.memoId}`);
    case 'months':
      return inCompany(link.companyId, '/papers/months');
    case 'practiceMonths':
      return inFirm(link.firmId, link.companyId ? `/practice/papers/months/${link.companyId}` : '/practice/papers/months');
    case 'signOff':
      return inCompany(link.companyId, `/sign-offs/${link.signOffId}`);
    case 'practiceSignOff':
      return inFirm(link.firmId, `/practice/sign-offs/${link.companyId}/${link.signOffId}`);
    case 'practiceClients':
      return inFirm(link.firmId, '/practice/clients');
  }
}
