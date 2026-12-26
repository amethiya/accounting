import type { NotificationLink } from '@books/shared';
import { router } from 'expo-router';
import type { Href } from 'expo-router';

import { listScopes, openCompany } from '../../shared/api/endpoints';
import { useSession } from '../../shared/session/store';

/** Where in the app an alert opens. Null: that part is only on the website for now. */
export function screenOf(link: NotificationLink): Href | null {
  switch (link.to) {
    case 'approval':
      return { pathname: '/approval/[id]', params: { id: link.itemId } };
    case 'practiceReview':
      return { pathname: '/approval/[id]', params: { id: link.itemId, companyId: link.companyId } };
    case 'document':
      if (link.documentType === 'purchase_bill') return { pathname: '/document/[kind]/[id]', params: { kind: 'bill', id: link.documentId } };
      if (link.documentType === 'sales_invoice') return { pathname: '/document/[kind]/[id]', params: { kind: 'invoice', id: link.documentId } };
      return null;
    case 'papers':
    case 'months':
    case 'practicePapers':
      return '/(tabs)/papers';
    case 'practiceMonths':
      return link.companyId ? '/(tabs)/papers' : '/nudge';
    case 'notice':
      return { pathname: '/notice/[id]', params: { id: link.noticeId } };
    case 'followUps':
      return '/owed';
    case 'signOff':
      return { pathname: '/sign-off/[id]', params: { id: link.signOffId } };
    case 'practiceSignOff':
      return { pathname: '/sign-off/[id]', params: { id: link.signOffId, companyId: link.companyId } };
    case 'payables':
    case 'receivables':
      return { pathname: '/report/[key]', params: { key: link.to } };
    default:
      return null;
  }
}

/** An alert can be about other books than the ones that are open. */
async function openWorkspaceOf(link: NotificationLink): Promise<void> {
  const { workspace, setWorkspace } = useSession.getState();
  if ('firmId' in link) {
    if (workspace?.kind === 'firm' && workspace.id === link.firmId) return;
    const firm = (await listScopes()).data.find((s) => s.scopeType === 'ca_firm' && s.scopeId === link.firmId);
    await setWorkspace({ kind: 'firm', id: link.firmId, name: firm?.name ?? '' });
  } else if (workspace?.kind !== 'company' || workspace.id !== link.companyId) {
    const company = await openCompany(link.companyId);
    await setWorkspace({ kind: 'company', id: company.id, name: company.name });
  }
}

/** False when the app has no screen for it. */
export async function openAlert(link: NotificationLink): Promise<boolean> {
  const screen = screenOf(link);
  if (!screen) return false;
  await openWorkspaceOf(link);
  router.navigate(screen);
  return true;
}
