import { Briefcase, Inbox } from 'lucide-react';
import { Link, Outlet, useLocation } from 'react-router-dom';

import { PRACTICE_CUSTOMER_LOGINS_PATH, PRACTICE_MONTHS_PATH, PRACTICE_PAPERS_PATH, WhatsAppNote } from '../../entities/customer-paper/index.js';
import { useFirmId } from '../../entities/review-queue/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { usePageCopy } from '../../shared/lib/page-copy.js';
import { EmptyState, PageContainer, PageHeader, TabNav, TabNavItem } from '../../shared/ui/index.js';

/** One header over three tabs: the papers all customers sent, who is complete for a month, and the customers with their logins. */
export function PracticePapersLayout() {
  const { t } = useAppTranslation(['portal', 'practice']);
  const page = usePageCopy({ title: t('portal:inbox.title'), description: t('portal:inbox.description') });
  const firmId = useFirmId();
  const pathname = useLocation().pathname.replace(/\/+$/, '');
  if (firmId === null) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <EmptyState icon={Briefcase} title={t('practice:clients.noFirm.title')} description={t('practice:clients.noFirm.body')} />
      </div>
    );
  }
  return (
    <PageContainer width="wide">
      <PageHeader
        icon={Inbox}
        title={page.title}
        description={page.description}
        tabs={
          <TabNav aria-label={t('portal:inbox.title')}>
            <TabNavItem asChild active={pathname === PRACTICE_PAPERS_PATH}>
              <Link to={PRACTICE_PAPERS_PATH}>{t('portal:tab.papers')}</Link>
            </TabNavItem>
            <TabNavItem asChild active={pathname.startsWith(PRACTICE_MONTHS_PATH)}>
              <Link to={PRACTICE_MONTHS_PATH}>{t('portal:tab.months')}</Link>
            </TabNavItem>
            <TabNavItem asChild active={pathname === PRACTICE_CUSTOMER_LOGINS_PATH}>
              <Link to={PRACTICE_CUSTOMER_LOGINS_PATH}>{t('portal:tab.customers')}</Link>
            </TabNavItem>
          </TabNav>
        }
      />
      {pathname === PRACTICE_PAPERS_PATH ? <WhatsAppNote from={{ firmId }} /> : null}
      <Outlet context={firmId} />
    </PageContainer>
  );
}
